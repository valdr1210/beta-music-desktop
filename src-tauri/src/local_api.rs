use crate::config::ConfigState;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

const MAX_CONCURRENT_CONNS: usize = 16;
const MAX_HEADER_BYTES: usize = 8192;
const MAX_STR_LEN: usize = 512;
const MAX_QUEUE_LEN: usize = 50;

static SERVER_STARTED: AtomicBool = AtomicBool::new(false);
static SHUTDOWN: AtomicBool = AtomicBool::new(false);
static ACTIVE_CONNS: AtomicUsize = AtomicUsize::new(0);

pub fn shutdown() {
    SHUTDOWN.store(true, Ordering::SeqCst);
}

pub struct LocalApiState {
    inner: Mutex<ApiSnapshot>,
}

struct ApiSnapshot {
    state: Value,
    queue: Value,
}

impl Default for LocalApiState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(ApiSnapshot {
                state: json!({
                    "running": true,
                    "video_id": "",
                    "title": "",
                    "artist": "",
                    "album": "",
                    "cover_url": "",
                    "paused": true,
                    "position_sec": 0.0,
                    "duration_sec": 0.0,
                    "liked": false,
                    "disliked": false,
                    "shuffle": false,
                    "repeat": "off",
                    "volume": 100,
                    "updated_at": 0
                }),
                queue: json!([]),
            }),
        }
    }
}

struct ConnGuard;

impl Drop for ConnGuard {
    fn drop(&mut self) {
        ACTIVE_CONNS.fetch_sub(1, Ordering::SeqCst);
    }
}

fn clamp_str(v: &Value) -> Value {
    match v.as_str() {
        Some(s) if s.len() > MAX_STR_LEN => json!(&s[..s.floor_char_boundary(MAX_STR_LEN)]),
        Some(s) => json!(s),
        None => json!(""),
    }
}

impl LocalApiState {
    pub fn update(&self, snapshot: Value) {
        let Ok(mut guard) = self.inner.lock() else {
            return;
        };
        if let Some(obj) = snapshot.as_object() {
            if let Some(q) = obj.get("queue").and_then(Value::as_array) {
                let capped: Vec<Value> = q
                    .iter()
                    .take(MAX_QUEUE_LEN)
                    .enumerate()
                    .filter_map(|(i, item)| {
                        let o = item.as_object()?;
                        let idx = o.get("index").and_then(Value::as_u64).unwrap_or(i as u64);
                        let dur = o
                            .get("duration_sec")
                            .and_then(Value::as_f64)
                            .filter(|v| v.is_finite() && *v >= 0.0)
                            .unwrap_or(0.0);
                        Some(json!({
                            "index": idx,
                            "video_id": o.get("video_id").map(clamp_str).unwrap_or_else(|| json!("")),
                            "title": o.get("title").map(clamp_str).unwrap_or_else(|| json!("")),
                            "artist": o.get("artist").map(clamp_str).unwrap_or_else(|| json!("")),
                            "duration_sec": dur,
                            "cover_url": o.get("cover_url").map(clamp_str).unwrap_or_else(|| json!("")),
                        }))
                    })
                    .collect();
                guard.queue = Value::Array(capped);
            }
            if let Some(dst) = guard.state.as_object_mut() {
                dst.insert("running".to_string(), json!(true));
                for key in ["video_id", "title", "artist", "album", "cover_url"] {
                    if let Some(v) = obj.get(key) {
                        dst.insert(key.to_string(), clamp_str(v));
                    }
                }
                for key in ["paused", "liked", "disliked", "shuffle"] {
                    if let Some(v) = obj.get(key).and_then(Value::as_bool) {
                        dst.insert(key.to_string(), json!(v));
                    }
                }
                for key in ["position_sec", "duration_sec"] {
                    if let Some(v) = obj.get(key).and_then(Value::as_f64) {
                        if v.is_finite() && v >= 0.0 {
                            dst.insert(key.to_string(), json!(v));
                        }
                    }
                }
                if let Some(r) = obj.get("repeat").and_then(Value::as_str) {
                    if matches!(r, "off" | "all" | "one") {
                        dst.insert("repeat".to_string(), json!(r));
                    }
                }
                if let Some(vol) = obj.get("volume").and_then(Value::as_f64) {
                    if vol.is_finite() {
                        dst.insert("volume".to_string(), json!(vol.clamp(0.0, 100.0).round()));
                    }
                }
                let now_ms = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0);
                dst.insert("updated_at".to_string(), json!(now_ms));
            }
        }
    }

    pub fn get_state_json(&self) -> Value {
        self.inner
            .lock()
            .map(|g| g.state.clone())
            .unwrap_or_else(|_| json!({ "running": true }))
    }

    pub fn get_queue_json(&self) -> Value {
        self.inner
            .lock()
            .map(|g| g.queue.clone())
            .unwrap_or_else(|_| json!([]))
    }
}

fn fill_csprng(buf: &mut [u8]) -> bool {
    #[cfg(target_os = "windows")]
    {
        #[link(name = "bcrypt")]
        extern "system" {
            fn BCryptGenRandom(
                h_algorithm: *mut core::ffi::c_void,
                pb_buffer: *mut u8,
                cb_buffer: u32,
                dw_flags: u32,
            ) -> i32;
        }
        const BCRYPT_USE_SYSTEM_PREFERRED_RNG: u32 = 0x0000_0002;
        let status = unsafe {
            BCryptGenRandom(
                core::ptr::null_mut(),
                buf.as_mut_ptr(),
                buf.len() as u32,
                BCRYPT_USE_SYSTEM_PREFERRED_RNG,
            )
        };
        status == 0
    }
    #[cfg(unix)]
    {
        if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
            return f.read_exact(buf).is_ok();
        }
        false
    }
    #[cfg(not(any(target_os = "windows", unix)))]
    {
        false
    }
}

pub fn generate_token() -> Result<String, String> {
    let mut bytes = [0u8; 24];
    if !fill_csprng(&mut bytes) {
        return Err("OS CSPRNG unavailable for token generation".to_string());
    }
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        out.push_str(&format!("{b:02x}"));
    }
    Ok(out)
}

pub fn ensure_token(cfg: &ConfigState) -> Result<String, String> {
    let existing = cfg
        .get_path("system.localApiToken")
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string();
    if existing.len() >= 32 {
        return Ok(existing);
    }
    let tok = generate_token()?;
    cfg.set_path("system.localApiToken", json!(tok));
    Ok(tok)
}

pub fn start_server_if_enabled(app: AppHandle) {
    let enabled = app.state::<ConfigState>().get_bool("system.localApiEnabled", false);
    if !enabled {
        return;
    }
    if let Err(e) = ensure_token(&app.state::<ConfigState>()) {
        eprintln!("[local_api] Failed to ensure token: {e}");
        return;
    }
    SHUTDOWN.store(false, Ordering::SeqCst);
    if SERVER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::Builder::new()
        .name("ytmr-local-api".to_string())
        .spawn(move || {
            let listener = match TcpListener::bind("127.0.0.1:8766") {
                Ok(l) => l,
                Err(e) => {
                    eprintln!("[local_api] Failed to bind 127.0.0.1:8766: {e}");
                    SERVER_STARTED.store(false, Ordering::SeqCst);
                    return;
                }
            };
            let _ = listener.set_nonblocking(true);
            while !SHUTDOWN.load(Ordering::SeqCst) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let _ = stream.set_nonblocking(false);
                        if ACTIVE_CONNS.fetch_add(1, Ordering::SeqCst) >= MAX_CONCURRENT_CONNS {
                            ACTIVE_CONNS.fetch_sub(1, Ordering::SeqCst);
                            drop(stream);
                            continue;
                        }
                        let app_handle = app.clone();
                        if std::thread::Builder::new()
                            .name("ytmr-api-client".to_string())
                            .spawn(move || {
                                let _guard = ConnGuard;
                                handle_client(stream, &app_handle);
                            })
                            .is_err()
                        {
                            ACTIVE_CONNS.fetch_sub(1, Ordering::SeqCst);
                        }
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(100));
                    }
                    Err(_) => std::thread::sleep(Duration::from_millis(50)),
                }
            }
            SERVER_STARTED.store(false, Ordering::SeqCst);
        })
        .ok();
}

fn ct_eq(a: &str, b: &str) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.bytes().zip(b.bytes()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Returns `Ok(Some(val))` if header appears once, `Ok(None)` if absent, `Err(())` if duplicated.
fn header_value_unique<'a>(req: &'a str, name: &str) -> Result<Option<&'a str>, ()> {
    let mut found: Option<&'a str> = None;
    for line in req.lines().skip(1) {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case(name) {
                if found.is_some() {
                    return Err(());
                }
                found = Some(v.trim());
            }
        }
    }
    Ok(found)
}

fn write_json(stream: &mut TcpStream, status: u16, reason: &str, body: &Value) {
    let payload = serde_json::to_string(body).unwrap_or_else(|_| "{}".to_string());
    let resp = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nX-Content-Type-Options: nosniff\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
        payload.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn url_decode(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(b) = u8::from_str_radix(hex, 16) {
                    out.push(b);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn parse_query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        let mut it = pair.splitn(2, '=');
        let k = url_decode(it.next()?);
        let v = it.next().unwrap_or("");
        if k == key {
            return Some(url_decode(v));
        }
    }
    None
}

fn handle_client(mut stream: TcpStream, app: &AppHandle) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));

    let cfg = app.state::<ConfigState>();
    if !cfg.get_bool("system.localApiEnabled", false) {
        write_json(
            &mut stream,
            403,
            "Forbidden",
            &json!({ "error": "local API is disabled" }),
        );
        return;
    }

    let mut buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];
    let deadline = std::time::Instant::now() + Duration::from_secs(3);
    loop {
        let Some(time_left) = deadline.checked_duration_since(std::time::Instant::now()) else {
            return;
        };
        if time_left.is_zero() {
            return;
        }
        let _ = stream.set_read_timeout(Some(time_left));
        let remaining = MAX_HEADER_BYTES.saturating_sub(buf.len());
        if remaining == 0 {
            write_json(
                &mut stream,
                431,
                "Request Header Fields Too Large",
                &json!({ "error": "headers too large" }),
            );
            return;
        }
        let to_read = remaining.min(chunk.len());
        let n = match stream.read(&mut chunk[..to_read]) {
            Ok(0) => break,
            Ok(n) => n,
            Err(_) => return,
        };
        buf.extend_from_slice(&chunk[..n]);
        if buf.windows(4).any(|w| w == b"\r\n\r\n") {
            break;
        }
    }
    if buf.is_empty() {
        return;
    }
    let req = String::from_utf8_lossy(&buf);
    let header_part = req.split("\r\n\r\n").next().unwrap_or(&req);

    // Block DNS rebinding & cross-site browser CSRF requests (reject duplicate headers)
    match header_value_unique(header_part, "host") {
        Ok(Some(host)) => {
            let hl = host.to_ascii_lowercase();
            if hl != "127.0.0.1:8766" && hl != "localhost:8766" {
                write_json(&mut stream, 403, "Forbidden", &json!({ "error": "invalid host" }));
                return;
            }
        }
        Ok(None) => {
            write_json(&mut stream, 403, "Forbidden", &json!({ "error": "missing host" }));
            return;
        }
        Err(()) => {
            write_json(&mut stream, 400, "Bad Request", &json!({ "error": "duplicate host header" }));
            return;
        }
    }
    let origin_hdr = match header_value_unique(header_part, "origin") {
        Ok(v) => v,
        Err(()) => {
            write_json(&mut stream, 400, "Bad Request", &json!({ "error": "duplicate origin header" }));
            return;
        }
    };
    let sfs_hdr = match header_value_unique(header_part, "sec-fetch-site") {
        Ok(v) => v,
        Err(()) => {
            write_json(&mut stream, 400, "Bad Request", &json!({ "error": "duplicate sec-fetch-site header" }));
            return;
        }
    };
    if origin_hdr.is_some() || sfs_hdr.is_some_and(|s| !s.eq_ignore_ascii_case("none")) {
        write_json(
            &mut stream,
            403,
            "Forbidden",
            &json!({ "error": "browser cross-origin request rejected" }),
        );
        return;
    }

    let expected = cfg
        .get_path("system.localApiToken")
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string();
    let provided = match header_value_unique(header_part, "x-api-token") {
        Ok(v) => v,
        Err(()) => {
            write_json(&mut stream, 400, "Bad Request", &json!({ "error": "duplicate token header" }));
            return;
        }
    };
    if expected.is_empty() || provided.is_none_or(|p| !ct_eq(p, &expected)) {
        write_json(
            &mut stream,
            401,
            "Unauthorized",
            &json!({ "error": "invalid or missing X-Api-Token" }),
        );
        return;
    }

    let first_line = match header_part.lines().next() {
        Some(l) => l,
        None => return,
    };
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let raw_target = parts.next().unwrap_or("");
    let (path, query) = match raw_target.split_once('?') {
        Some((p, q)) => (p, q),
        None => (raw_target, ""),
    };

    match (method, path) {
        ("GET", "/api/state") => {
            let state = app.state::<LocalApiState>().get_state_json();
            write_json(&mut stream, 200, "OK", &state);
        }
        ("GET", "/api/queue") => {
            let queue = app.state::<LocalApiState>().get_queue_json();
            write_json(&mut stream, 200, "OK", &queue);
        }
        ("POST", p) if p.starts_with("/api/cmd/") => {
            let cmd = &p["/api/cmd/".len()..];
            let valid = matches!(
                cmd,
                "toggle-play"
                    | "play"
                    | "pause"
                    | "next"
                    | "prev"
                    | "like"
                    | "dislike"
                    | "shuffle"
                    | "repeat"
            );
            if !valid {
                write_json(
                    &mut stream,
                    400,
                    "Bad Request",
                    &json!({ "error": "unknown command" }),
                );
                return;
            }
            let _ = app.emit_to("main", "ytmr:command", json!({ "cmd": cmd }));
            write_json(&mut stream, 200, "OK", &json!({ "ok": true }));
        }
        ("POST", "/api/seek") => {
            let Some(sec) = parse_query_param(query, "sec")
                .and_then(|v| v.parse::<f64>().ok())
                .filter(|v| v.is_finite() && *v >= 0.0)
            else {
                write_json(
                    &mut stream,
                    400,
                    "Bad Request",
                    &json!({ "error": "invalid or missing sec parameter" }),
                );
                return;
            };
            let _ = app.emit_to("main", "ytmr:command", json!({ "cmd": "seek", "sec": sec }));
            write_json(&mut stream, 200, "OK", &json!({ "ok": true }));
        }
        ("POST", "/api/volume") => {
            let Some(val) = parse_query_param(query, "value")
                .and_then(|v| v.parse::<f64>().ok())
                .filter(|v| v.is_finite() && (0.0..=100.0).contains(v))
            else {
                write_json(
                    &mut stream,
                    400,
                    "Bad Request",
                    &json!({ "error": "invalid or missing value parameter (0..100)" }),
                );
                return;
            };
            let _ = app.emit_to("main", "ytmr:command", json!({ "cmd": "volume", "value": val }));
            write_json(&mut stream, 200, "OK", &json!({ "ok": true }));
        }
        ("POST", "/api/play-index") => {
            let Some(idx) = parse_query_param(query, "i").and_then(|v| v.parse::<usize>().ok())
            else {
                write_json(
                    &mut stream,
                    400,
                    "Bad Request",
                    &json!({ "error": "invalid or missing i parameter" }),
                );
                return;
            };
            let _ = app.emit_to("main", "ytmr:command", json!({ "cmd": "play-index", "index": idx }));
            write_json(&mut stream, 200, "OK", &json!({ "ok": true }));
        }
        ("GET", _) | ("POST", _) => {
            write_json(&mut stream, 404, "Not Found", &json!({ "error": "not found" }));
        }
        _ => {
            write_json(
                &mut stream,
                405,
                "Method Not Allowed",
                &json!({ "error": "method not allowed" }),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_is_hex_and_long() {
        let t = generate_token().expect("CSPRNG should succeed");
        assert_eq!(t.len(), 48);
        assert!(t.bytes().all(|b| b.is_ascii_hexdigit()));
    }

    #[test]
    fn header_value_unique_rejects_duplicates() {
        let req = "GET /api/state HTTP/1.1\r\nHost: 127.0.0.1:8766\r\nX-Api-Token: a\r\nX-Api-Token: b\r\n";
        assert_eq!(header_value_unique(req, "host"), Ok(Some("127.0.0.1:8766")));
        assert_eq!(header_value_unique(req, "origin"), Ok(None));
        assert!(header_value_unique(req, "x-api-token").is_err());
    }

    #[test]
    fn parse_query_param_decodes_keys_and_values() {
        assert_eq!(
            parse_query_param("foo%20bar=hello+world%21&x=1", "foo bar"),
            Some("hello world!".to_string())
        );
    }

    #[test]
    fn ct_eq_matches_exact() {
        assert!(ct_eq("abc123", "abc123"));
        assert!(!ct_eq("abc123", "abc124"));
        assert!(!ct_eq("abc", "abcd"));
    }
}
