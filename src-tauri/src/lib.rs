mod commands;
mod config;
mod local_api;
mod tray;

use config::ConfigState;
use serde_json::json;
use std::time::Duration;
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

const PRELOAD_JS: &str = include_str!("../../frontend/preload.js");
const PAGE_CSS: &str = include_str!("../../frontend/page.css");
const SHADOW_CSS: &str = include_str!("../../frontend/ui.css");

const APP_JS: &str = concat!(
    include_str!("../../frontend/core.js"),
    "\n;\n",
    include_str!("../../frontend/i18n.js"),
    "\n;\n",
    include_str!("../../frontend/ui.js"),
    "\n;\n",
    include_str!("../../frontend/miniplayer.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/adblocker.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/sponsorblock.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/themes.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/player-enhancements.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/synced-lyrics.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/visualizer.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/custom-css.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/playlist-export.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/layout-customizer.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/your-mix.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/hide-videos.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/clean-home.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/new-design.js"),
    "\n;\n",
    include_str!("../../frontend/plugins/uncut.js"),
    "\n;\nwindow.YTMR && window.YTMR.boot();\n"
);

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let cmd = if shortcut.key == Code::MediaPlayPause {
                        Some("toggle-play")
                    } else if shortcut.key == Code::MediaTrackNext {
                        Some("next")
                    } else if shortcut.key == Code::MediaTrackPrevious {
                        Some("prev")
                    } else if shortcut.key == Code::MediaStop {
                        Some("pause")
                    } else {
                        None
                    };
                    if let Some(c) = cmd {
                        let _ = app.emit_to("main", "ytmr:command", json!({ "cmd": c }));
                    }
                })
                .build(),
        )
        .setup(|app| {
            let handle = app.handle();
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("ytm-rust"));
            let cfg = ConfigState::load(config_dir);

            let raw_w = cfg.get_f64("window.width", 1240.0);
            let raw_h = cfg.get_f64("window.height", 780.0);
            let width = if raw_w < 520.0 { 1240.0 } else { raw_w };
            let height = if raw_h < 400.0 { 780.0 } else { raw_h };
            let pos_x = cfg.get_f64("window.x", f64::NAN);
            let pos_y = cfg.get_f64("window.y", f64::NAN);
            let maximized = cfg.get_bool("window.maximized", false);
            let always_on_top = cfg.get_bool("system.alwaysOnTop", false);
            let proxy_cfg = cfg
                .get_path("system.proxy")
                .as_str()
                .unwrap_or("system")
                .trim()
                .to_string();

            if cfg.get_bool("system.startAtLogin", false) {
                commands::apply_autostart(true);
            }

            let mut sanitized_cfg = cfg.get_sanitized();
            if let Some(sys) = sanitized_cfg.get_mut("system").and_then(serde_json::Value::as_object_mut) {
                sys.remove("localApiToken");
            }
            let initial_cfg_json =
                serde_json::to_string(&sanitized_cfg).unwrap_or_else(|_| "{}".to_string());
            let page_css_json =
                serde_json::to_string(PAGE_CSS).unwrap_or_else(|_| "\"\"".to_string());
            let shadow_css_json =
                serde_json::to_string(SHADOW_CSS).unwrap_or_else(|_| "\"\"".to_string());

            let pkg_ver = env!("CARGO_PKG_VERSION");
            let preload_script = format!(
                "if (window.self === window.top && (window.location.hostname === 'music.youtube.com' || window.location.hostname.endsWith('.music.youtube.com'))) {{\n\
                   window.__YTMR_CONFIG__ = {initial_cfg_json};\n\
                   window.__YTMR_VERSION__ = \"{pkg_ver}\";\n\
                   window.__YTMR_PAGE_CSS__ = {page_css_json};\n\
                   window.__YTMR_SHADOW_CSS__ = {shadow_css_json};\n\
                   {PRELOAD_JS}\n\
                   (function() {{\n\
                     var runApp = function() {{\n\
                       if (window.__YTMR_APP_LOADED__) return;\n\
                       window.__YTMR_APP_LOADED__ = true;\n\
                       {APP_JS}\n\
                     }};\n\
                     if (document.readyState === 'loading') {{\n\
                       document.addEventListener('DOMContentLoaded', runApp, {{ once: true }});\n\
                     }} else {{\n\
                       runApp();\n\
                     }}\n\
                   }})();\n\
                 }}"
            );

            app.manage(cfg);
            app.manage(tray::TrayTrackState::default());
            app.manage(local_api::LocalApiState::default());
            local_api::start_server_if_enabled(handle.clone());

            let url: tauri::Url = "https://music.youtube.com".parse().unwrap();

            let mut builder = WebviewWindowBuilder::new(handle, "main", WebviewUrl::External(url))
                .title("βeta Music")
                .inner_size(width, height)
                .min_inner_size(520.0, 400.0)
                .always_on_top(always_on_top)
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .initialization_script(&preload_script);

            let mut browser_args: Vec<&str> = vec![
                "--autoplay-policy=no-user-gesture-required",
                "--enable-gpu-rasterization",
            ];
            if proxy_cfg.eq_ignore_ascii_case("off")
                || proxy_cfg.eq_ignore_ascii_case("none")
                || proxy_cfg.eq_ignore_ascii_case("direct")
            {
                browser_args.push("--no-proxy-server");
            } else if !proxy_cfg.is_empty() && !proxy_cfg.eq_ignore_ascii_case("system") {
                if let Ok(proxy_url) = proxy_cfg.parse::<tauri::Url>() {
                    if matches!(proxy_url.scheme(), "http" | "https" | "socks5" | "socks5h") {
                        builder = builder.proxy_url(proxy_url);
                    }
                }
            }
            builder = builder.additional_browser_args(&browser_args.join(" "));

            if pos_x.is_finite()
                && pos_y.is_finite()
                && pos_x > -32000.0
                && pos_y > -32000.0
                && !(pos_x == -1.0 && pos_y == -1.0)
            {
                builder = builder.position(pos_x, pos_y);
            } else {
                builder = builder.center();
            }

            let app_for_popup = handle.clone();
            let win = builder
                .on_page_load(|webview, payload| {
                    if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
                        && payload
                            .url()
                            .host_str()
                            .is_some_and(|h| h == "music.youtube.com" || h.ends_with(".music.youtube.com"))
                    {
                        let script = format!(
                            "if (!window.__YTMR_APP_LOADED__) {{ window.__YTMR_APP_LOADED__ = true; {APP_JS} }}"
                        );
                        let _ = webview.eval(&script);
                    }
                })
                .on_new_window(move |url, _features| {
                    let host = url.host_str().unwrap_or("");
                    if url.scheme() == "https"
                        && matches!(
                            host,
                            "accounts.google.com"
                                | "myaccount.google.com"
                                | "consent.youtube.com"
                                | "music.youtube.com"
                        )
                    {
                        tauri::webview::NewWindowResponse::Allow
                    } else {
                        if matches!(url.scheme(), "http" | "https") {
                            use tauri_plugin_opener::OpenerExt;
                            let _ = app_for_popup.opener().open_url(url.as_str(), None::<&str>);
                        }
                        tauri::webview::NewWindowResponse::Deny
                    }
                })
                .build()?;

            if maximized {
                let _ = win.maximize();
            }

            let _ = tray::ensure_tray(handle);
            if handle.state::<ConfigState>().get_bool("system.tray", false) {
                tray::ensure_tray_menu_window(handle);
            }

            for code in [
                Code::MediaPlayPause,
                Code::MediaTrackNext,
                Code::MediaTrackPrevious,
                Code::MediaStop,
            ] {
                let _ = app.global_shortcut().register(Shortcut::new(None, code));
            }

            let win_clone = win.clone();
            let app_handle = handle.clone();
            let (flush_tx, flush_rx) = std::sync::mpsc::channel::<()>();
            let app_flusher = handle.clone();
            let _ = std::thread::Builder::new()
                .name("ytmr-bounds-flush".to_string())
                .spawn(move || {
                    while flush_rx.recv().is_ok() {
                        // Coalesce burst resize/move events into a single disk write
                        while flush_rx.recv_timeout(Duration::from_millis(400)).is_ok() {}
                        app_flusher.state::<ConfigState>().flush_disk();
                    }
                });
            win.on_window_event(move |event| {
                let state = app_handle.state::<ConfigState>();
                let schedule_flush = || {
                    let _ = flush_tx.send(());
                };
                match event {
                    WindowEvent::Resized(PhysicalSize { width, height }) => {
                        if *width > 0 && *height > 0 && !win_clone.is_minimized().unwrap_or(false) {
                            let is_max = win_clone.is_maximized().unwrap_or(false);
                            let prev_max = state.get_bool("window.maximized", false);
                            if is_max != prev_max {
                                let _ = app_handle.emit_to("main", "ytmr:maximized", json!(is_max));
                            }
                            state.set_path_memory("window.maximized", json!(is_max));
                            if !is_max {
                                if let Ok(scale) = win_clone.scale_factor() {
                                    let lw = (*width as f64 / scale).round() as i64;
                                    let lh = (*height as f64 / scale).round() as i64;
                                    if lw >= 520 && lh >= 400 {
                                        state.set_path_memory("window.width", json!(lw));
                                        state.set_path_memory("window.height", json!(lh));
                                    }
                                }
                            }
                            schedule_flush();
                        }
                    }
                    WindowEvent::Moved(PhysicalPosition { x, y }) => {
                        if !win_clone.is_maximized().unwrap_or(false)
                            && !win_clone.is_minimized().unwrap_or(false)
                        {
                            if let Ok(scale) = win_clone.scale_factor() {
                                let lx = (*x as f64 / scale).round() as i64;
                                let ly = (*y as f64 / scale).round() as i64;
                                if lx > -32000 && ly > -32000 {
                                    state.set_path_memory("window.x", json!(lx));
                                    state.set_path_memory("window.y", json!(ly));
                                    schedule_flush();
                                }
                            }
                        }
                    }
                    WindowEvent::CloseRequested { api, .. } => {
                        state.flush_disk();
                        let tray_visible = app_handle
                            .tray_by_id("main-tray")
                            .is_some();
                        if state.get_bool("system.tray", false) && tray_visible {
                            api.prevent_close();
                            let _ = win_clone.hide();
                        }
                    }
                    _ => {}
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::ytmr_get_config,
            commands::ytmr_save_config,
            commands::ytmr_window_action,
            commands::ytmr_update_track,
            commands::ytmr_tray_action,
            commands::ytmr_tray_get_state,
            commands::ytmr_api_update_state,
            commands::ytmr_read_local_index,
            commands::ytmr_set_system_option,
            commands::ytmr_open_external,
            commands::ytmr_install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running YouTube Music Rust app");
}
