use crate::config::{write_private_atomic, ConfigState};
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

const AUTH_FILE: &str = "ytm-auth.json";
const YTM_ORIGIN: &str = "https://music.youtube.com";
const DPAPI_MAGIC: &[u8] = b"DPAPI1:";

#[cfg(target_os = "windows")]
mod dpapi {
    use core::ffi::c_void;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(h_mem: *mut c_void) -> *mut c_void;
    }

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

    pub fn protect(plain: &[u8]) -> Option<Vec<u8>> {
        let input = DataBlob {
            cb_data: plain.len().try_into().ok()?,
            pb_data: plain.as_ptr() as *mut u8,
        };
        let mut output = DataBlob {
            cb_data: 0,
            pb_data: core::ptr::null_mut(),
        };
        let ok = unsafe {
            CryptProtectData(
                &input,
                core::ptr::null(),
                core::ptr::null(),
                core::ptr::null_mut(),
                core::ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 || output.pb_data.is_null() {
            return None;
        }
        let slice = unsafe { core::slice::from_raw_parts(output.pb_data, output.cb_data as usize) };
        let res = slice.to_vec();
        unsafe {
            LocalFree(output.pb_data as *mut c_void);
        }
        Some(res)
    }

    pub fn unprotect(cipher: &[u8]) -> Option<Vec<u8>> {
        let input = DataBlob {
            cb_data: cipher.len().try_into().ok()?,
            pb_data: cipher.as_ptr() as *mut u8,
        };
        let mut output = DataBlob {
            cb_data: 0,
            pb_data: core::ptr::null_mut(),
        };
        let ok = unsafe {
            CryptUnprotectData(
                &input,
                core::ptr::null_mut(),
                core::ptr::null(),
                core::ptr::null_mut(),
                core::ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 || output.pb_data.is_null() {
            return None;
        }
        let slice = unsafe { core::slice::from_raw_parts(output.pb_data, output.cb_data as usize) };
        let res = slice.to_vec();
        unsafe {
            LocalFree(output.pb_data as *mut c_void);
        }
        Some(res)
    }
}

fn encode_auth_bytes(plain_json: &[u8]) -> Result<Vec<u8>, String> {
    #[cfg(target_os = "windows")]
    {
        if let Some(enc) = dpapi::protect(plain_json) {
            let mut out = Vec::with_capacity(DPAPI_MAGIC.len() + enc.len());
            out.extend_from_slice(DPAPI_MAGIC);
            out.extend_from_slice(&enc);
            return Ok(out);
        }
        Err("dpapi_protect_failed".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(plain_json.to_vec())
    }
}

fn decode_auth_bytes(raw: &[u8]) -> (Option<SavedAuth>, bool) {
    if let Some(cipher) = raw.strip_prefix(DPAPI_MAGIC) {
        #[cfg(target_os = "windows")]
        {
            let plain = dpapi::unprotect(cipher);
            let parsed = plain
                .and_then(|b| serde_json::from_slice::<SavedAuth>(&b).ok())
                .filter(|a| !a.cookie.is_empty() && !a.sapisid.is_empty());
            return (parsed, false);
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = cipher;
            return (None, false);
        }
    }
    let parsed = serde_json::from_slice::<SavedAuth>(raw)
        .ok()
        .filter(|a| !a.cookie.is_empty() && !a.sapisid.is_empty());
    // Signal migration to DPAPI on Windows if plaintext JSON was loaded
    let needs_migrate = cfg!(target_os = "windows") && parsed.is_some();
    (parsed, needs_migrate)
}

pub struct AuthState {
    pub data: Mutex<Option<SavedAuth>>,
    pub file_path: PathBuf,
}

#[derive(Clone, serde::Serialize, serde::Deserialize)]
pub struct SavedAuth {
    pub cookie: String,
    pub sapisid: String,
}

impl AuthState {
    pub fn load(config_dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&config_dir);
        let file_path = config_dir.join(AUTH_FILE);
        let (data, needs_migrate) = fs::read(&file_path)
            .ok()
            .map(|raw| decode_auth_bytes(&raw))
            .unwrap_or((None, false));
        let state = Self {
            data: Mutex::new(data.clone()),
            file_path,
        };
        if needs_migrate {
            if let Some(auth) = data {
                state.save(auth);
            }
        }
        state
    }

    pub fn is_signed_in(&self) -> bool {
        self.data.lock().ok().and_then(|g| g.clone()).is_some()
    }

    pub fn get(&self) -> Option<SavedAuth> {
        self.data.lock().ok().and_then(|g| g.clone())
    }

    pub fn save(&self, auth: SavedAuth) {
        if let Ok(json_bytes) = serde_json::to_vec(&auth) {
            match encode_auth_bytes(&json_bytes) {
                Ok(encoded) => {
                    if let Err(e) = write_private_atomic(&self.file_path, &encoded) {
                        eprintln!("[auth] failed to persist auth securely: {e}");
                    }
                }
                Err(e) => {
                    eprintln!("[auth] refusing to write plaintext auth ({e})");
                }
            }
        }
        if let Ok(mut g) = self.data.lock() {
            *g = Some(auth);
        }
    }

    pub fn clear(&self) {
        let _ = fs::remove_file(&self.file_path);
        if let Ok(mut g) = self.data.lock() {
            *g = None;
        }
    }

    /// Build Cookie + Authorization (SAPISIDHASH / SAPISID1PHASH / SAPISID3PHASH) headers for authenticated InnerTube calls.
    pub fn auth_headers(&self) -> Option<(String, String)> {
        let auth = self.get()?;
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let authorization = build_sapisid_authorization(&auth.cookie, &auth.sapisid, ts);
        Some((auth.cookie, authorization))
    }
}

fn extract_cookie_val<'a>(cookie: &'a str, target_name: &str) -> Option<&'a str> {
    for part in cookie.split(';') {
        if let Some((k, v)) = part.trim().split_once('=') {
            if k.trim() == target_name {
                let val = v.trim();
                if !val.is_empty() {
                    return Some(val);
                }
            }
        }
    }
    None
}

fn build_sapisid_authorization(cookie: &str, fallback_sapisid: &str, ts: u64) -> String {
    let mut parts = Vec::with_capacity(3);
    let sapisid = extract_cookie_val(cookie, "SAPISID").unwrap_or(fallback_sapisid);
    if !sapisid.is_empty() {
        let hash = sha1_hex(format!("{ts} {sapisid} {YTM_ORIGIN}").as_bytes());
        parts.push(format!("SAPISIDHASH {ts}_{hash}"));
    }
    if let Some(p1) = extract_cookie_val(cookie, "__Secure-1PAPISID") {
        let hash = sha1_hex(format!("{ts} {p1} {YTM_ORIGIN}").as_bytes());
        parts.push(format!("SAPISID1PHASH {ts}_{hash}"));
    }
    if let Some(p3) = extract_cookie_val(cookie, "__Secure-3PAPISID") {
        let hash = sha1_hex(format!("{ts} {p3} {YTM_ORIGIN}").as_bytes());
        parts.push(format!("SAPISID3PHASH {ts}_{hash}"));
    }
    if parts.is_empty() && !fallback_sapisid.is_empty() {
        let hash = sha1_hex(format!("{ts} {fallback_sapisid} {YTM_ORIGIN}").as_bytes());
        parts.push(format!("SAPISIDHASH {ts}_{hash}"));
    }
    parts.join(" ")
}

/// Minimal pure-Rust SHA-1 (FIPS 180-4) for YouTube SAPISIDHASH header.
fn sha1_hex(data: &[u8]) -> String {
    let mut h0: u32 = 0x67452301;
    let mut h1: u32 = 0xEFCDAB89;
    let mut h2: u32 = 0x98BADCFE;
    let mut h3: u32 = 0x10325476;
    let mut h4: u32 = 0xC3D2E1F0;

    let mut msg = data.to_vec();
    let bit_len = (msg.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.as_chunks::<64>().0 {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }

        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A827999),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDC),
                _ => (b ^ c ^ d, 0xCA62C1D6),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }

        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }

    format!("{h0:08x}{h1:08x}{h2:08x}{h3:08x}{h4:08x}")
}

#[tauri::command]
pub fn ytmr_auth_status(auth: tauri::State<'_, AuthState>) -> Value {
    json!({ "signedIn": auth.is_signed_in() })
}

#[tauri::command]
pub fn ytmr_auth_logout(app: AppHandle, auth: tauri::State<'_, AuthState>) -> Value {
    auth.clear();
    if let Some(auth_win) = app.get_webview_window("auth") {
        let _ = auth_win.close();
    }
    if let Some(yt_win) = app.get_webview_window("yt-player") {
        let _ = yt_win.close();
    }
    let _ = app.emit_to("main", "ytmr:auth-changed", json!({ "signedIn": false }));
    json!({ "signedIn": false })
}

#[tauri::command]
pub async fn ytmr_auth_start(
    app: AppHandle,
    cfg: tauri::State<'_, ConfigState>,
) -> Result<Value, String> {
    if let Some(existing) = app.get_webview_window("auth") {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(json!({ "ok": true, "opened": true }));
    }

    let login_url: tauri::Url =
        "https://accounts.google.com/ServiceLogin?prompt=select_account&service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F"
            .parse()
            .map_err(|e| format!("bad_login_url: {e}"))?;

    let proxy_cfg = cfg
        .get_path("system.proxy")
        .as_str()
        .unwrap_or("system")
        .trim()
        .to_string();

    // Use an isolated incognito profile so every sign-in starts with a clean Google session
    // (always lets users choose any account) without wiping main window localStorage!
    let mut builder = WebviewWindowBuilder::new(&app, "auth", WebviewUrl::External(login_url))
        .title("Вход в YouTube Music — βeta Music")
        .inner_size(520.0, 680.0)
        .incognito(true)
        .center();

    let lower = proxy_cfg.to_ascii_lowercase();
    if matches!(lower.as_str(), "off" | "none" | "direct") {
        #[cfg(target_os = "windows")]
        {
            builder = builder.additional_browser_args("--no-proxy-server");
        }
    } else if !proxy_cfg.is_empty() && lower != "system" {
        if let Ok(proxy_url) = proxy_cfg.parse::<tauri::Url>() {
            if matches!(proxy_url.scheme(), "http" | "https" | "socks5" | "socks5h") {
                builder = builder.proxy_url(proxy_url);
            }
        }
    }

    let _win = builder
        .build()
        .map_err(|e| format!("auth_window_error: {e}"))?;

    let app_poll = app.clone();
    let _ = std::thread::Builder::new()
        .name("ytmr-auth-poll".to_string())
        .spawn(move || {
            let ytm_url: tauri::Url = YTM_ORIGIN.parse().unwrap();
            for _ in 0..300 {
                std::thread::sleep(Duration::from_millis(800));
                if app_poll.get_webview_window("auth").is_none() {
                    return;
                }

                // Query URL and cookies on the main thread (WebView requirement).
                let (tx, rx) = std::sync::mpsc::channel();
                let app_main = app_poll.clone();
                let ytm_clone = ytm_url.clone();
                if app_poll
                    .run_on_main_thread(move || {
                        let Some(auth_win) = app_main.get_webview_window("auth") else {
                            let _ = tx.send(None);
                            return;
                        };
                        let on_ytm = auth_win.url().ok().is_some_and(|cur_url| {
                            let host = cur_url.host_str().unwrap_or("");
                            host == "music.youtube.com" || host.ends_with(".music.youtube.com")
                        });
                        if !on_ytm {
                            let _ = tx.send(Some(None));
                            return;
                        }
                        let cookies = auth_win.cookies_for_url(ytm_clone).ok();
                        let _ = tx.send(Some(cookies));
                    })
                    .is_err()
                {
                    return;
                }

                let cookies = match rx.recv_timeout(Duration::from_secs(3)) {
                    Ok(Some(Some(c))) => c,
                    Ok(Some(None)) => continue,
                    Ok(None) | Err(_) => return,
                };

                let mut pairs = Vec::new();
                let mut sapisid = String::new();
                for c in cookies {
                    let name = c.name();
                    let val = c.value();
                    if !val.is_empty()
                        && (name == "SAPISID"
                            || (sapisid.is_empty()
                                && matches!(name, "__Secure-3PAPISID" | "__Secure-1PAPISID")))
                    {
                        sapisid = val.to_string();
                    }
                    if matches!(
                        name,
                        "SID"
                            | "HSID"
                            | "SSID"
                            | "APISID"
                            | "SAPISID"
                            | "__Secure-1PSID"
                            | "__Secure-3PSID"
                            | "__Secure-1PAPISID"
                            | "__Secure-3PAPISID"
                            | "LOGIN_INFO"
                            | "SIDCC"
                            | "__Secure-1PSIDCC"
                            | "__Secure-3PSIDCC"
                            | "YSC"
                            | "PREF"
                    ) {
                        pairs.push(format!("{name}={val}"));
                    }
                }

                if !sapisid.is_empty() && !pairs.is_empty() {
                    let cookie_header = pairs.join("; ");
                    app_poll.state::<AuthState>().save(SavedAuth {
                        cookie: cookie_header,
                        sapisid,
                    });
                    let app_close = app_poll.clone();
                    let _ = app_poll.run_on_main_thread(move || {
                        if let Some(auth_win) = app_close.get_webview_window("auth") {
                            let _ = auth_win.close();
                        }
                    });
                    let _ = app_poll.emit_to(
                        "main",
                        "ytmr:auth-changed",
                        json!({ "signedIn": true }),
                    );
                    return;
                }
            }
            let _ = app_poll.emit_to("main", "ytmr:auth-timeout", json!({ "signedIn": false }));
        });

    Ok(json!({ "ok": true, "opened": true }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha1_rfc3174_vectors() {
        assert_eq!(sha1_hex(b""), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
        assert_eq!(sha1_hex(b"abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
        assert_eq!(
            sha1_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
            "84983e441c3bd26ebaae4aa1f95129e5e54670f1"
        );
    }

    #[test]
    fn auth_dpapi_roundtrip() {
        let plain = br#"{"cookie":"SID=1","sapisid":"abc"}"#;
        let encoded = encode_auth_bytes(plain).expect("encode_auth_bytes");
        #[cfg(target_os = "windows")]
        assert!(encoded.starts_with(DPAPI_MAGIC));
        let (decoded, needs_migrate) = decode_auth_bytes(&encoded);
        let auth = decoded.expect("roundtrip auth should decode");
        assert_eq!(auth.sapisid, "abc");
        assert!(!needs_migrate);
    }

    #[test]
    fn sapisid_authorization_includes_1p_and_3p() {
        let hdr = build_sapisid_authorization(
            "SAPISID=aaa; __Secure-1PAPISID=bbb; __Secure-3PAPISID=ccc",
            "aaa",
            1_700_000_000,
        );
        assert!(hdr.contains("SAPISIDHASH 1700000000_"));
        assert!(hdr.contains("SAPISID1PHASH 1700000000_"));
        assert!(hdr.contains("SAPISID3PHASH 1700000000_"));
    }
}
