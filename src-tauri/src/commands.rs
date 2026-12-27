use crate::config::ConfigState;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

pub fn apply_autostart(enabled: bool) {
    #[cfg(target_os = "windows")]
    {
        if let Ok(exe) = std::env::current_exe() {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let raw_exe = exe.display().to_string();
            if raw_exe.contains('"') || raw_exe.contains('\r') || raw_exe.contains('\n') {
                return;
            }
            let quoted = format!("\"{raw_exe}\"");
            let key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
            if enabled {
                let _ = std::process::Command::new("reg")
                    .creation_flags(CREATE_NO_WINDOW)
                    .args(["add", key, "/v", "YTMRust", "/t", "REG_SZ", "/d", &quoted, "/f"])
                    .output();
            } else {
                let _ = std::process::Command::new("reg")
                    .creation_flags(CREATE_NO_WINDOW)
                    .args(["delete", key, "/v", "YTMRust", "/f"])
                    .output();
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        let base = std::env::var_os("XDG_CONFIG_HOME")
            .map(std::path::PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| std::path::PathBuf::from(h).join(".config")));
        if let Some(config_dir) = base {
            let autostart_dir = config_dir.join("autostart");
            let desktop_file = autostart_dir.join("beta-music.desktop");
            if enabled {
                if let Ok(exe) = std::env::current_exe() {
                    let _ = std::fs::create_dir_all(&autostart_dir);
                    let escaped_exec = exe
                        .display()
                        .to_string()
                        .replace('\r', "")
                        .replace('\n', "")
                        .replace('\\', "\\\\")
                        .replace('"', "\\\"")
                        .replace('%', "%%")
                        .replace('$', "\\$")
                        .replace('`', "\\`");
                    let content = format!(
                        "[Desktop Entry]\nType=Application\nName=βeta Music\nExec=\"{escaped_exec}\"\nX-GNOME-Autostart-enabled=true\n"
                    );
                    let _ = std::fs::write(&desktop_file, content);
                }
            } else {
                let _ = std::fs::remove_file(&desktop_file);
            }
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    let _ = enabled;
}

#[tauri::command]
pub fn ytmr_get_config(state: State<'_, ConfigState>) -> Value {
    state.get_sanitized()
}

#[tauri::command]
pub fn ytmr_save_config(state: State<'_, ConfigState>, patch: Value) -> Value {
    state.replace_merged(patch)
}

#[tauri::command]
pub fn ytmr_window_action(app: AppHandle, action: String) -> Value {
    let Some(win) = app.get_webview_window("main") else {
        return Value::Null;
    };
    match action.as_str() {
        "minimize" => {
            let _ = win.minimize();
            Value::Null
        }
        "toggle_maximize" => {
            let is_max = win.is_maximized().unwrap_or(false);
            if is_max {
                let _ = win.unmaximize();
            } else {
                let _ = win.maximize();
            }
            json!(!is_max)
        }
        "is_maximized" => json!(win.is_maximized().unwrap_or(false)),
        "close" => {
            let _ = win.close();
            Value::Null
        }
        "start_dragging" => {
            let _ = win.start_dragging();
            Value::Null
        }
        "reload" => {
            let _ = win.eval("window.location.reload()");
            Value::Null
        }
        "restart" => {
            app.state::<ConfigState>().flush_disk();
            app.restart();
        }
        "devtools" => {
            #[cfg(debug_assertions)]
            if win.is_devtools_open() {
                win.close_devtools();
            } else {
                win.open_devtools();
            }
            Value::Null
        }
        _ => Value::Null,
    }
}

#[tauri::command]
pub fn ytmr_update_track(app: AppHandle, title: String, artist: String, paused: bool) {
    let display = if title.is_empty() {
        "βeta Music".to_string()
    } else if artist.is_empty() {
        format!("{title} — βeta Music")
    } else {
        format!("{title} — {artist}")
    };

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_title(&display);
    }
    crate::tray::set_tray_tooltip(&app, &display);
    crate::tray::update_tray_track(&app, &title, &artist, paused);
}

#[tauri::command]
pub fn ytmr_tray_action(app: AppHandle, action: String) {
    crate::tray::handle_tray_action(&app, &action);
}

#[tauri::command]
pub fn ytmr_tray_get_state(app: AppHandle) -> Value {
    crate::tray::get_tray_state_json(&app)
}

#[tauri::command]
pub fn ytmr_api_update_state(state: State<'_, crate::local_api::LocalApiState>, snapshot: Value) {
    state.update(snapshot);
}

#[tauri::command]
pub fn ytmr_read_local_index() -> Value {
    const MAX_INDEX_BYTES: u64 = 20 * 1024 * 1024;
    if let Some(target) = std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(|p| p.join("index.json")))
    {
        if let Ok(meta) = std::fs::symlink_metadata(&target) {
            if !meta.file_type().is_symlink() && meta.is_file() && meta.len() <= MAX_INDEX_BYTES {
                if let Some(v) = std::fs::read_to_string(&target)
                    .ok()
                    .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                    .filter(|v| v.is_object())
                {
                    return json!({ "ok": true, "source": "local", "entries": v });
                }
            }
        }
    }
    json!({ "ok": false, "source": "none", "entries": {} })
}

#[tauri::command]
pub fn ytmr_set_system_option(
    app: AppHandle,
    state: State<'_, ConfigState>,
    key: String,
    value: Value,
) -> Value {
    match key.as_str() {
        "alwaysOnTop" => {
            let b = value.as_bool().unwrap_or(false);
            state.set_path("system.alwaysOnTop", json!(b));
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_always_on_top(b);
            }
        }
        "localApiEnabled" => {
            let b = value.as_bool().unwrap_or(false);
            state.set_path("system.localApiEnabled", json!(b));
            if b {
                let _ = crate::local_api::ensure_token(&state);
                crate::local_api::start_server_if_enabled(app.clone());
            }
        }
        "regenerateApiToken" => {
            let tok = crate::local_api::generate_token();
            state.set_path("system.localApiToken", json!(tok));
        }
        "tray" => {
            let b = value.as_bool().unwrap_or(false);
            state.set_path("system.tray", json!(b));
            let _ = crate::tray::ensure_tray(&app);
            if b {
                let app_main = app.clone();
                let _ = app.run_on_main_thread(move || {
                    crate::tray::ensure_tray_menu_window(&app_main);
                });
            }
        }
        "trayClickPlayPause" => {
            let b = value.as_bool().unwrap_or(false);
            state.set_path("system.trayClickPlayPause", json!(b));
        }
        "startAtLogin" => {
            let b = value.as_bool().unwrap_or(false);
            state.set_path("system.startAtLogin", json!(b));
            apply_autostart(b);
        }
        "resumeLastTrack" => {
            let b = value.as_bool().unwrap_or(true);
            state.set_path("system.resumeLastTrack", json!(b));
        }
        "accentColor" | "gruvboxAccent" => {
            if let Some(color) = value.as_str() {
                let s = color.trim();
                let valid = (s.len() == 4 || s.len() == 7)
                    && s.starts_with('#')
                    && s[1..].bytes().all(|b| b.is_ascii_hexdigit());
                if valid {
                    state.set_path(&format!("system.{key}"), json!(s));
                }
            }
        }
        "language" => {
            if let Some(lang) = value.as_str() {
                if matches!(
                    lang,
                    "en_US" | "ru_RU" | "zh_CN" | "de_DE" | "fr_FR" | "es_ES" | "pt_BR" | "ja_JP"
                ) {
                    state.set_path("system.language", json!(lang));
                }
            }
        }
        "proxy" => {
            if let Some(proxy) = value.as_str() {
                let trimmed = proxy.trim();
                let lower = trimmed.to_ascii_lowercase();
                if trimmed.is_empty() || lower == "system" {
                    state.set_path("system.proxy", json!("system"));
                } else if matches!(lower.as_str(), "off" | "none" | "direct") {
                    state.set_path("system.proxy", json!(lower));
                } else if let Ok(parsed) = tauri::Url::parse(trimmed) {
                    if matches!(parsed.scheme(), "http" | "https" | "socks5" | "socks5h") {
                        state.set_path("system.proxy", json!(parsed.as_str()));
                    }
                }
            }
        }
        "openConfig" => {
            let path = state.file_path.to_string_lossy().to_string();
            let _ = app.opener().open_path(path, None::<&str>);
        }
        _ => {}
    }
    state.get_sanitized()
}

#[tauri::command]
pub fn ytmr_open_external(app: AppHandle, url: String) {
    if let Ok(parsed) = tauri::Url::parse(url.trim()) {
        if matches!(parsed.scheme(), "http" | "https") {
            let _ = app.opener().open_url(parsed.as_str(), None::<&str>);
        }
    }
}

#[tauri::command]
pub async fn ytmr_install_update(app: AppHandle) -> Result<String, String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "no_update".to_string())?;
    let ver = update.version.clone();
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
    #[allow(unreachable_code)]
    Ok(ver)
}
