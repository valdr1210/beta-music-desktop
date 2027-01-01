use crate::config::ConfigState;
use serde_json::{json, Value};
use std::fs::{self, File};
use std::io::Write;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::Semaphore;

static YTDLP_SEM: OnceLock<Arc<Semaphore>> = OnceLock::new();
static YTDLP_PATH_CACHE: OnceLock<std::sync::Mutex<Option<PathBuf>>> = OnceLock::new();
const MAX_YTDLP_CONNS: usize = 4;
const YTDLP_TIMEOUT: Duration = Duration::from_secs(45);

fn ytdlp_semaphore() -> Arc<Semaphore> {
    YTDLP_SEM
        .get_or_init(|| Arc::new(Semaphore::new(MAX_YTDLP_CONNS)))
        .clone()
}

#[cfg(windows)]
const YTDLP_BIN: &str = "yt-dlp.exe";
#[cfg(not(windows))]
const YTDLP_BIN: &str = "yt-dlp";

#[cfg(windows)]
const YTDLP_ASSET_NAME: &str = "yt-dlp.exe";
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const YTDLP_ASSET_NAME: &str = "yt-dlp_linux";
#[cfg(all(target_os = "linux", target_arch = "aarch64"))]
const YTDLP_ASSET_NAME: &str = "yt-dlp_linux_aarch64";
#[cfg(not(any(
    windows,
    all(target_os = "linux", target_arch = "x86_64"),
    all(target_os = "linux", target_arch = "aarch64")
)))]
const YTDLP_ASSET_NAME: &str = "yt-dlp";

const YTDLP_SHA256SUMS_URL: &str =
    "https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS";

// Minimal pure-Rust SHA-256 (FIPS 180-4) — avoids adding external crypto crates.
struct Sha256 {
    h: [u32; 8],
    buf: [u8; 64],
    buf_len: usize,
    total_len: u64,
}

impl Sha256 {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];

    fn new() -> Self {
        Self {
            h: [
                0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
                0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
            ],
            buf: [0u8; 64],
            buf_len: 0,
            total_len: 0,
        }
    }

    fn compress(&mut self, block: &[u8; 64]) {
        let mut w = [0u32; 64];
        for (i, chunk) in block.as_chunks::<4>().0.iter().enumerate() {
            w[i] = u32::from_be_bytes(*chunk);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = self.h;
        for (i, wi) in w.iter().enumerate() {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(Self::K[i]).wrapping_add(*wi);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        self.h[0] = self.h[0].wrapping_add(a);
        self.h[1] = self.h[1].wrapping_add(b);
        self.h[2] = self.h[2].wrapping_add(c);
        self.h[3] = self.h[3].wrapping_add(d);
        self.h[4] = self.h[4].wrapping_add(e);
        self.h[5] = self.h[5].wrapping_add(f);
        self.h[6] = self.h[6].wrapping_add(g);
        self.h[7] = self.h[7].wrapping_add(hh);
    }

    fn update(&mut self, data: &[u8]) {
        self.total_len = self.total_len.wrapping_add(data.len() as u64);
        let mut idx = 0;
        while idx < data.len() {
            let take = (64 - self.buf_len).min(data.len() - idx);
            self.buf[self.buf_len..self.buf_len + take].copy_from_slice(&data[idx..idx + take]);
            self.buf_len += take;
            idx += take;
            if self.buf_len == 64 {
                let block = self.buf;
                self.compress(&block);
                self.buf_len = 0;
            }
        }
    }

    fn finalize_hex(mut self) -> String {
        let bit_len = self.total_len.wrapping_mul(8);
        self.buf[self.buf_len] = 0x80;
        self.buf_len += 1;
        if self.buf_len > 56 {
            self.buf[self.buf_len..64].fill(0);
            let block = self.buf;
            self.compress(&block);
            self.buf_len = 0;
        }
        self.buf[self.buf_len..56].fill(0);
        self.buf[56..64].copy_from_slice(&bit_len.to_be_bytes());
        let block = self.buf;
        self.compress(&block);
        let mut out = String::with_capacity(64);
        for word in self.h {
            use std::fmt::Write;
            let _ = write!(out, "{word:08x}");
        }
        out
    }
}

async fn fetch_expected_sha256(client: &reqwest::Client) -> Result<String, String> {
    let res = client
        .get(YTDLP_SHA256SUMS_URL)
        .header(reqwest::header::USER_AGENT, "BetaMusicDesktop/2.0")
        .send()
        .await
        .map_err(|e| format!("ytdlp_sums_fetch_error: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("ytdlp_sums_http_{}", res.status().as_u16()));
    }
    let text = res
        .text()
        .await
        .map_err(|e| format!("ytdlp_sums_read_error: {e}"))?;
    if text.len() > 256 * 1024 {
        return Err("ytdlp_sums_too_large".to_string());
    }
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        let Some(hash) = parts.next() else { continue };
        let Some(file) = parts.next() else { continue };
        let clean_file = file.trim_start_matches('*');
        if clean_file == YTDLP_ASSET_NAME && hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Ok(hash.to_ascii_lowercase());
        }
    }
    Err("ytdlp_sums_missing_asset".to_string())
}

const MAX_YTDLP_BYTES: u64 = 60 * 1024 * 1024;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn app_bin_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("bin"))
}

fn cache_ytdlp_path(path: PathBuf) -> PathBuf {
    let cell = YTDLP_PATH_CACHE.get_or_init(|| std::sync::Mutex::new(None));
    if let Ok(mut g) = cell.lock() {
        *g = Some(path.clone());
    }
    path
}

pub fn find_ytdlp_with_app(app: Option<&AppHandle>) -> Option<PathBuf> {
    if let Some(cell) = YTDLP_PATH_CACHE.get() {
        if let Ok(g) = cell.lock() {
            if let Some(cached) = g.as_ref() {
                if cached.is_file() {
                    return Some(cached.clone());
                }
            }
        }
    }

    // 1. Beside executable (prefer onedir yt-dlp/yt-dlp.exe to avoid PyInstaller _MEI unpack)
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let onedir = dir.join("yt-dlp").join(YTDLP_BIN);
            if onedir.is_file() {
                return Some(cache_ytdlp_path(onedir));
            }
            let bundled = dir.join(YTDLP_BIN);
            if bundled.is_file() {
                return Some(cache_ytdlp_path(bundled));
            }
        }
    }

    // 2. Fallback app config bin/ (used if exe dir is read-only)
    if let Some(app_h) = app {
        if let Some(dir) = app_bin_dir(app_h) {
            let onedir = dir.join("yt-dlp").join(YTDLP_BIN);
            if onedir.is_file() {
                return Some(cache_ytdlp_path(onedir));
            }
            let cand = dir.join(YTDLP_BIN);
            if cand.is_file() {
                return Some(cache_ytdlp_path(cand));
            }
        }
    }

    find_ytdlp().map(cache_ytdlp_path)
}

pub fn find_ytdlp() -> Option<PathBuf> {
    // 1. Beside executable
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let bundled = dir.join(YTDLP_BIN);
            if bundled.is_file() {
                return Some(bundled);
            }
        }
    }

    // 2. WinGet Links & Packages (Windows only)
    #[cfg(windows)]
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let base = PathBuf::from(local).join("Microsoft").join("WinGet");
        let link = base.join("Links").join(YTDLP_BIN);
        if link.is_file() {
            return Some(link);
        }
        let pkgs = base.join("Packages");
        if let Ok(entries) = fs::read_dir(pkgs) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
                if name.starts_with("yt-dlp.yt-dlp") {
                    let cand = entry.path().join(YTDLP_BIN);
                    if cand.is_file() {
                        return Some(cand);
                    }
                }
            }
        }
    }

    // 3. PATH
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let cand = dir.join(YTDLP_BIN);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }

    None
}

fn is_valid_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

pub(crate) fn validated_proxy(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let lower = trimmed.to_ascii_lowercase();
    if trimmed.is_empty() || lower == "system" {
        return None;
    }
    if matches!(lower.as_str(), "off" | "none" | "direct") {
        return Some(String::new());
    }
    let parsed = tauri::Url::parse(trimmed).ok()?;
    if matches!(parsed.scheme(), "http" | "https" | "socks5" | "socks5h") {
        Some(parsed.as_str().to_string())
    } else {
        None
    }
}

pub async fn download_audio_file(
    app: Option<&AppHandle>,
    cfg: &ConfigState,
    video_id: &str,
    out_path: &Path,
) -> Result<u64, String> {
    if !is_valid_video_id(video_id) {
        return Err("invalid_video_id".to_string());
    }
    let bin = find_ytdlp_with_app(app).ok_or_else(|| "ytdlp_not_found".to_string())?;
    let proxy_arg = validated_proxy(cfg.get_path("system.proxy").as_str().unwrap_or("system"));
    let vid = video_id.to_string();
    let target = out_path.to_path_buf();

    let _permit = ytdlp_semaphore()
        .acquire_owned()
        .await
        .map_err(|_| "ytdlp_semaphore_closed".to_string())?;

    let join = tauri::async_runtime::spawn_blocking(move || {
        let url = format!("https://www.youtube.com/watch?v={vid}");
        let mut cmd = Command::new(&bin);
        cmd.stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);
        if let Some(p) = proxy_arg {
            cmd.arg("--proxy").arg(p);
        }
        cmd.args([
            "-4",
            "--no-playlist",
            "--no-warnings",
            "--no-call-home",
            "--no-progress",
            "--no-part",
            "--socket-timeout",
            "12",
            "--retries",
            "2",
            "--fragment-retries",
            "2",
            "-f",
            "bestaudio[ext=m4a]/bestaudio",
            "--force-overwrites",
            "-o",
        ])
        .arg(&target)
        .arg("--")
        .arg(&url);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("ytdlp_spawn_error: {e}"))?;
        let started = Instant::now();
        let status = loop {
            match child.try_wait() {
                Ok(Some(st)) => break st,
                Ok(None) => {
                    if started.elapsed() >= YTDLP_TIMEOUT {
                        let _ = child.kill();
                        let _ = child.wait();
                        let _ = fs::remove_file(&target);
                        return Err("ytdlp_timeout".to_string());
                    }
                    std::thread::sleep(Duration::from_millis(80));
                }
                Err(e) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(format!("ytdlp_wait_error: {e}"));
                }
            }
        };

        if !status.success() {
            let mut stderr_buf = String::new();
            if let Some(mut se) = child.stderr.take() {
                use std::io::Read;
                let _ = se.read_to_string(&mut stderr_buf);
            }
            let msg = stderr_buf
                .trim()
                .lines()
                .last()
                .unwrap_or("ytdlp_download_failed");
            let _ = fs::remove_file(&target);
            return Err(format!("ytdlp_download_error: {msg}"));
        }

        let meta = fs::metadata(&target).map_err(|e| format!("ytdlp_missing_file: {e}"))?;
        if meta.len() == 0 {
            return Err("empty_download".to_string());
        }
        Ok(meta.len())
    });

    tokio::time::timeout(YTDLP_TIMEOUT, join)
        .await
        .map_err(|_| "ytdlp_timeout".to_string())?
        .map_err(|e| format!("ytdlp_join_error: {e}"))?
}

fn is_allowed_github_redirect(url: &reqwest::Url) -> bool {
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let h = host.to_ascii_lowercase();
    h == "github.com" || h.ends_with(".githubusercontent.com")
}

fn build_download_client(cfg: &ConfigState) -> Result<reqwest::Client, String> {
    let proxy_arg = validated_proxy(cfg.get_path("system.proxy").as_str().unwrap_or("system"));

    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("too many redirects");
        }
        if !is_allowed_github_redirect(attempt.url()) {
            return attempt.error("blocked redirect host");
        }
        attempt.follow()
    });

    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(300))
        .redirect(redirect_policy);

    match proxy_arg {
        Some(p) if p.is_empty() => builder = builder.no_proxy(),
        Some(p) => {
            if let Ok(proxy) = reqwest::Proxy::all(&p) {
                builder = builder.proxy(proxy);
            }
        }
        None => {}
    }

    builder.build().map_err(|e| format!("http_client_error: {e}"))
}

fn choose_install_dir(app: &AppHandle) -> Result<PathBuf, String> {
    // Primary: right beside executable
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let probe = dir.join(format!(".ytmr-write-probe-{}-{stamp}", std::process::id()));
            if File::create(&probe).is_ok() {
                let _ = fs::remove_file(&probe);
                return Ok(dir.to_path_buf());
            }
        }
    }
    // Fallback if exe directory is read-only (e.g. Program Files / AppImage / /usr/bin)
    let fallback = app_bin_dir(app).ok_or_else(|| "no_install_dir".to_string())?;
    fs::create_dir_all(&fallback).map_err(|e| format!("bin_dir_error: {e}"))?;
    Ok(fallback)
}

fn emit_ytdlp_error(app: &AppHandle, err: &str) {
    let _ = app.emit_to(
        "main",
        "ytmr:ytdlp-progress",
        json!({ "status": "error", "error": err }),
    );
}

#[tauri::command]
pub async fn ytmr_ytdlp_status(app: AppHandle) -> Value {
    let found = tauri::async_runtime::spawn_blocking(move || find_ytdlp_with_app(Some(&app)))
        .await
        .ok()
        .flatten();
    match found {
        Some(p) => json!({ "installed": true, "path": p.to_string_lossy().to_string() }),
        None => json!({ "installed": false, "path": "" }),
    }
}

#[tauri::command]
pub async fn ytmr_ensure_ytdlp(
    app: AppHandle,
    cfg: State<'_, ConfigState>,
) -> Result<Value, String> {
    if let Some(existing) = find_ytdlp_with_app(Some(&app)) {
        let _ = app.emit_to(
            "main",
            "ytmr:ytdlp-progress",
            json!({ "status": "done", "percent": 100 }),
        );
        return Ok(json!({ "ok": true, "installed": true, "path": existing.to_string_lossy().to_string() }));
    }

    let install_dir = choose_install_dir(&app).inspect_err(|e| {
        emit_ytdlp_error(&app, e);
    })?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dest = install_dir.join(YTDLP_BIN);
    let part = install_dir.join(format!(".yt-dlp-{}-{stamp}.part", std::process::id()));

    let _ = app.emit_to(
        "main",
        "ytmr:ytdlp-progress",
        json!({ "status": "downloading", "percent": 0, "received": 0, "total": 0 }),
    );

    let client = build_download_client(&cfg).inspect_err(|e| {
        emit_ytdlp_error(&app, e);
    })?;
    let expected_sha256 = fetch_expected_sha256(&client).await.inspect_err(|e| {
        emit_ytdlp_error(&app, e);
    })?;
    let release_url = format!("https://github.com/yt-dlp/yt-dlp/releases/latest/download/{YTDLP_ASSET_NAME}");
    let mut res = client
        .get(&release_url)
        .header(reqwest::header::USER_AGENT, "BetaMusicDesktop/2.0")
        .send()
        .await
        .map_err(|e| {
            let msg = format!("ytdlp_fetch_error: {e}");
            emit_ytdlp_error(&app, &msg);
            msg
        })?;

    if !res.status().is_success() {
        let msg = format!("ytdlp_http_{}", res.status().as_u16());
        emit_ytdlp_error(&app, &msg);
        return Err(msg);
    }

    let total = res.content_length().unwrap_or(0);
    if total > MAX_YTDLP_BYTES {
        let msg = "ytdlp_too_large".to_string();
        emit_ytdlp_error(&app, &msg);
        return Err(msg);
    }

    let mut file = File::create(&part).map_err(|e| {
        let msg = format!("ytdlp_file_error: {e}");
        emit_ytdlp_error(&app, &msg);
        msg
    })?;
    let mut received: u64 = 0;
    let mut hasher = Sha256::new();
    let mut last_emit = Instant::now();
    let mut last_pct: i64 = -1;

    let dl_res: Result<(), String> = async {
        while let Some(chunk) = res
            .chunk()
            .await
            .map_err(|e| format!("ytdlp_stream_error: {e}"))?
        {
            received = received.saturating_add(chunk.len() as u64);
            if received > MAX_YTDLP_BYTES {
                return Err("ytdlp_too_large".to_string());
            }
            hasher.update(&chunk);
            file.write_all(&chunk)
                .map_err(|e| format!("ytdlp_write_error: {e}"))?;
            let pct = if total > 0 {
                ((received as f64 / total as f64) * 100.0).round().clamp(0.0, 100.0) as i64
            } else {
                0
            };
            if last_emit.elapsed() >= Duration::from_millis(80) || pct != last_pct {
                last_emit = Instant::now();
                last_pct = pct;
                let _ = app.emit_to(
                    "main",
                    "ytmr:ytdlp-progress",
                    json!({ "status": "downloading", "percent": pct, "received": received, "total": total }),
                );
            }
        }
        file.flush().map_err(|e| format!("ytdlp_flush_error: {e}"))?;
        Ok(())
    }
    .await;

    drop(file);
    if let Err(e) = dl_res {
        let _ = fs::remove_file(&part);
        emit_ytdlp_error(&app, &e);
        return Err(e);
    }
    if received < 1024 * 1024 {
        let _ = fs::remove_file(&part);
        let msg = "ytdlp_incomplete".to_string();
        emit_ytdlp_error(&app, &msg);
        return Err(msg);
    }
    let actual_sha256 = hasher.finalize_hex();
    if !actual_sha256.eq_ignore_ascii_case(&expected_sha256) {
        let _ = fs::remove_file(&part);
        let msg = "ytdlp_sha256_mismatch".to_string();
        emit_ytdlp_error(&app, &msg);
        return Err(msg);
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let meta = fs::metadata(&part).map_err(|e| {
            let _ = fs::remove_file(&part);
            let msg = format!("ytdlp_meta_error: {e}");
            emit_ytdlp_error(&app, &msg);
            msg
        })?;
        let mut perms = meta.permissions();
        perms.set_mode(0o755);
        fs::set_permissions(&part, perms).map_err(|e| {
            let _ = fs::remove_file(&part);
            let msg = format!("ytdlp_chmod_error: {e}");
            emit_ytdlp_error(&app, &msg);
            msg
        })?;
    }

    if let Err(e) = fs::rename(&part, &dest) {
        let _ = fs::remove_file(&part);
        let msg = format!("ytdlp_rename_error: {e}");
        emit_ytdlp_error(&app, &msg);
        return Err(msg);
    }

    let _ = app.emit_to(
        "main",
        "ytmr:ytdlp-progress",
        json!({ "status": "done", "percent": 100 }),
    );
    Ok(json!({ "ok": true, "installed": true, "path": dest.to_string_lossy().to_string() }))
}
