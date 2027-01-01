mod auth;
mod commands;
mod config;
mod downloader;
mod innertube;
mod local_api;
mod qr_auth;
mod tray;
mod yt_player;
mod ytdlp;

use config::ConfigState;
use serde_json::json;
use std::time::Duration;
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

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
            let cfg = ConfigState::load(config_dir.clone());
            let auth_state = auth::AuthState::load(config_dir);

            let raw_w = cfg.get_f64("window.width", 1280.0);
            let raw_h = cfg.get_f64("window.height", 720.0);
            let width = if raw_w.is_finite() && raw_w >= 720.0 { raw_w } else { 1280.0 };
            let height = if raw_h.is_finite() && raw_h >= 500.0 { raw_h } else { 720.0 };
            let pos_x = cfg.get_f64("window.x", f64::NAN);
            let pos_y = cfg.get_f64("window.y", f64::NAN);
            let maximized = cfg.get_bool("window.maximized", false);
            let always_on_top = cfg.get_bool("system.alwaysOnTop", false);

            if cfg.get_bool("system.startAtLogin", false) {
                tauri::async_runtime::spawn_blocking(|| {
                    if let Err(e) = commands::apply_autostart(true) {
                        eprintln!("[autostart] startup sync failed: {e}");
                    }
                });
            }

            // Pre-warm HTTP/2 client + DNS/TLS pool in background while WebView2 boots
            innertube::init_playback_log(app.handle());
            innertube::warmup_client(&cfg);

            app.manage(cfg);
            app.manage(auth_state);
            app.manage(qr_auth::QrAuthState::default());
            app.manage(tray::TrayTrackState::default());
            app.manage(local_api::LocalApiState::default());
            app.manage(yt_player::YtPlayerState::default());
            local_api::start_server_if_enabled(handle.clone());

            let mut builder = WebviewWindowBuilder::new(
                handle,
                "main",
                WebviewUrl::App("index.html".into()),
            )
            .title("βeta Music")
            .inner_size(width, height)
            .min_inner_size(720.0, 500.0)
            .always_on_top(always_on_top)
            .decorations(false)
            .transparent(true)
            .disable_drag_drop_handler()
            .shadow(false);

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

            let win = builder.build()?;
            if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png")) {
                let _ = win.set_icon(icon);
            }

            if maximized {
                let _ = win.maximize();
            }

            // Create tray icon only; tray-menu WebView2 is created lazily on first right-click
            // (avoids spawning a second WebView2 instance during cold startup).
            let _ = tray::ensure_tray(handle);

            // Silently fetch ffmpeg on first launch so .m4a downloads get embedded metadata & cover art.
            downloader::ensure_ffmpeg_in_background(handle.clone());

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
                                    if lw >= 720 && lh >= 500 {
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
                        let tray_visible = app_handle.tray_by_id("main-tray").is_some();
                        if state.get_bool("system.tray", false) && tray_visible {
                            api.prevent_close();
                            let _ = win_clone.hide();
                        } else {
                            local_api::shutdown();
                            for label in ["yt-player", "tray-menu", "auth"] {
                                if let Some(w) = app_handle.get_webview_window(label) {
                                    let _ = w.close();
                                }
                            }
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
            downloader::ytmr_download_track,
            downloader::ytmr_open_downloads_dir,
            innertube::ytmr_account_info,
            innertube::ytmr_search_suggestions,
            innertube::ytmr_search,
            innertube::ytmr_browse,
            innertube::ytmr_home,
            innertube::ytmr_library,
            innertube::ytmr_playlists,
            innertube::ytmr_create_playlist,
            innertube::ytmr_delete_playlist,
            innertube::ytmr_add_to_playlist,
            innertube::ytmr_like_track,
            innertube::ytmr_dislike_track,
            innertube::ytmr_mix,
            innertube::ytmr_resolve_stream,
            innertube::ytmr_prefetch_stream,
            innertube::ytmr_debug_log,
            auth::ytmr_auth_status,
            auth::ytmr_auth_start,
            auth::ytmr_auth_logout,
            qr_auth::ytmr_qr_auth_start,
            qr_auth::ytmr_qr_auth_poll,
            qr_auth::ytmr_qr_auth_cancel,
            yt_player::ytmr_yt_load,
            yt_player::ytmr_yt_play,
            yt_player::ytmr_yt_pause,
            yt_player::ytmr_yt_seek,
            yt_player::ytmr_yt_volume,
            yt_player::ytmr_yt_stop,
            ytdlp::ytmr_ytdlp_status,
            ytdlp::ytmr_ensure_ytdlp,
        ])
        .run(tauri::generate_context!())
        .expect("error while running βeta Music app");
}
