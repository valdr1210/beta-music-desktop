use crate::auth::{AuthState, SavedAuth};
use crate::config::ConfigState;
use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{
    engine::general_purpose::{STANDARD as B64_STD, URL_SAFE_NO_PAD as B64_URL},
    Engine,
};
use qrcode::{render::svg, QrCode};
use rand::RngCore;
use serde_json::{json, Value};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};

const FIREBASE_RTDB_URL: &str = "https://beta-music-e154e-default-rtdb.firebaseio.com";
const SESSION_TTL: Duration = Duration::from_secs(120);

static QR_HTTP_CACHE: OnceLock<Mutex<Option<(String, reqwest::Client)>>> = OnceLock::new();

#[derive(Clone)]
struct QrSession {
    sid: String,
    key: [u8; 32],
    created_at: Instant,
}

#[derive(Default)]
pub struct QrAuthState {
    session: Mutex<Option<QrSession>>,
}

fn get_qr_client(cfg: &ConfigState) -> Result<reqwest::Client, String> {
    let proxy_cfg = cfg
        .get_path("system.proxy")
        .as_str()
        .unwrap_or("system")
        .trim()
        .to_string();
    let cell = QR_HTTP_CACHE.get_or_init(|| Mutex::new(None));
    if let Ok(guard) = cell.lock() {
        if let Some((cached, client)) = guard.as_ref() {
            if *cached == proxy_cfg {
                return Ok(client.clone());
            }
        }
    }
    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(10));
    let lower = proxy_cfg.to_ascii_lowercase();
    if matches!(lower.as_str(), "off" | "none" | "direct") {
        builder = builder.no_proxy();
    } else if !proxy_cfg.is_empty() && lower != "system" {
        if let Ok(parsed) = tauri::Url::parse(&proxy_cfg) {
            if matches!(parsed.scheme(), "http" | "https" | "socks5" | "socks5h") {
                if let Ok(proxy) = reqwest::Proxy::all(parsed.as_str()) {
                    builder = builder.proxy(proxy);
                }
            }
        }
    }
    let client = builder
        .build()
        .map_err(|e| format!("http_client_error: {e}"))?;
    if let Ok(mut guard) = cell.lock() {
        *guard = Some((proxy_cfg, client.clone()));
    }
    Ok(client)
}

fn to_hex_lower(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

fn decrypt_payload(key: &[u8; 32], iv_b64: &str, ct_b64: &str) -> Result<SavedAuth, String> {
    let iv = B64_STD
        .decode(iv_b64.trim())
        .map_err(|e| format!("invalid_iv: {e}"))?;
    if iv.len() != 12 {
        return Err("invalid_iv_length".to_string());
    }
    let ct = B64_STD
        .decode(ct_b64.trim())
        .map_err(|e| format!("invalid_ct: {e}"))?;
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|e| format!("cipher_init: {e}"))?;
    let plain = cipher
        .decrypt(Nonce::from_slice(&iv), ct.as_ref())
        .map_err(|_| "decrypt_failed".to_string())?;
    let auth: SavedAuth =
        serde_json::from_slice(&plain).map_err(|e| format!("invalid_payload_json: {e}"))?;
    if auth.cookie.trim().is_empty() || auth.sapisid.trim().is_empty() {
        return Err("empty_auth_fields".to_string());
    }
    Ok(SavedAuth {
        cookie: auth.cookie.trim().to_string(),
        sapisid: auth.sapisid.trim().to_string(),
    })
}

async fn delete_remote_session(client: &reqwest::Client, sid: &str) {
    let url = format!("{FIREBASE_RTDB_URL}/qr_sessions/{sid}.json");
    let _ = client.delete(url).send().await;
}

#[tauri::command]
pub fn ytmr_qr_auth_start(qr_state: State<'_, QrAuthState>) -> Result<Value, String> {
    let mut sid_bytes = [0u8; 16];
    let mut key = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut sid_bytes);
    rand::rngs::OsRng.fill_bytes(&mut key);

    let sid = to_hex_lower(&sid_bytes);
    let key_b64 = B64_URL.encode(key);
    let uri = format!("betamusic://qr-auth?sid={sid}&k={key_b64}");

    let code = QrCode::new(uri.as_bytes()).map_err(|e| format!("qr_encode_failed: {e}"))?;
    let svg_markup = code
        .render::<svg::Color<'_>>()
        .min_dimensions(220, 220)
        .dark_color(svg::Color("#111114"))
        .light_color(svg::Color("#ffffff"))
        .quiet_zone(true)
        .build();

    if let Ok(mut guard) = qr_state.session.lock() {
        *guard = Some(QrSession {
            sid: sid.clone(),
            key,
            created_at: Instant::now(),
        });
    }

    Ok(json!({
        "sid": sid,
        "svg": svg_markup,
        "expiresIn": SESSION_TTL.as_secs(),
    }))
}

#[tauri::command]
pub async fn ytmr_qr_auth_poll(
    app: AppHandle,
    cfg: State<'_, ConfigState>,
    qr_state: State<'_, QrAuthState>,
    auth_state: State<'_, AuthState>,
) -> Result<Value, String> {
    let session = qr_state.session.lock().ok().and_then(|g| g.clone());
    let Some(session) = session else {
        return Ok(json!({ "status": "idle" }));
    };
    let client = get_qr_client(&cfg)?;
    if session.created_at.elapsed() >= SESSION_TTL {
        if let Ok(mut g) = qr_state.session.lock() {
            if g.as_ref().is_some_and(|s| s.sid == session.sid) {
                *g = None;
            }
        }
        delete_remote_session(&client, &session.sid).await;
        return Ok(json!({ "status": "expired" }));
    }

    let url = format!("{FIREBASE_RTDB_URL}/qr_sessions/{}.json", session.sid);
    let resp = match client.get(&url).send().await {
        Ok(r) => r,
        Err(e) => return Ok(json!({ "status": "waiting", "warn": e.to_string() })),
    };
    if !resp.status().is_success() {
        return Ok(json!({ "status": "waiting" }));
    }
    let body: Value = match resp.json().await {
        Ok(v) => v,
        Err(_) => return Ok(json!({ "status": "waiting" })),
    };
    if body.is_null() {
        return Ok(json!({ "status": "waiting" }));
    }

    let ct = body.get("ct").and_then(|v| v.as_str()).unwrap_or("");
    let iv = body.get("iv").and_then(|v| v.as_str()).unwrap_or("");
    if ct.is_empty() || iv.is_empty() {
        return Ok(json!({ "status": "waiting" }));
    }

    let saved = match decrypt_payload(&session.key, iv, ct) {
        Ok(s) => s,
        Err(e) => {
            if let Ok(mut g) = qr_state.session.lock() {
                if g.as_ref().is_some_and(|s| s.sid == session.sid) {
                    *g = None;
                }
            }
            delete_remote_session(&client, &session.sid).await;
            return Err(e);
        }
    };

    // Atomically verify this session is still active BEFORE persisting auth (prevents TOCTOU race)
    let still_active = qr_state
        .session
        .lock()
        .ok()
        .map(|mut g| {
            if g.as_ref().is_some_and(|s| s.sid == session.sid) {
                *g = None;
                true
            } else {
                false
            }
        })
        .unwrap_or(false);
    if !still_active {
        delete_remote_session(&client, &session.sid).await;
        return Ok(json!({ "status": "idle" }));
    }

    auth_state.save(saved);
    delete_remote_session(&client, &session.sid).await;

    let _ = app.emit_to("main", "ytmr:auth-changed", json!({ "signedIn": true }));
    Ok(json!({ "status": "authenticated" }))
}

#[tauri::command]
pub async fn ytmr_qr_auth_cancel(
    cfg: State<'_, ConfigState>,
    qr_state: State<'_, QrAuthState>,
) -> Result<Value, String> {
    let prev = qr_state.session.lock().ok().and_then(|mut g| g.take());
    if let Some(session) = prev {
        if let Ok(client) = get_qr_client(&cfg) {
            delete_remote_session(&client, &session.sid).await;
        }
    }
    Ok(json!({ "ok": true }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use aes_gcm::aead::Aead;

    #[test]
    fn aes_gcm_roundtrip() {
        let key = [7u8; 32];
        let iv = [3u8; 12];
        let cipher = Aes256Gcm::new_from_slice(&key).unwrap();
        let plain = br#"{"cookie":"SID=1; SAPISID=xyz","sapisid":"xyz"}"#;
        let ct = cipher.encrypt(Nonce::from_slice(&iv), plain.as_ref()).unwrap();
        let iv_b64 = B64_STD.encode(iv);
        let ct_b64 = B64_STD.encode(ct);
        let decoded = decrypt_payload(&key, &iv_b64, &ct_b64).expect("decrypt");
        assert_eq!(decoded.sapisid, "xyz");
        assert_eq!(decoded.cookie, "SID=1; SAPISID=xyz");
    }
}
