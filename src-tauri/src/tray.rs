use crate::config::ConfigState;
use serde_json::{json, Value};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::image::Image;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const TRAY_ICON_BYTES: &[u8] = include_bytes!("../icons/tray.png");
const TRAY_PAUSED_ICON_BYTES: &[u8] = include_bytes!("../icons/tray-paused.png");

const MENU_W: f64 = 248.0;
const MENU_H: f64 = 242.0;

#[derive(Default)]
pub struct TrayTrackState {
    inner: Mutex<TrackInfo>,
}

#[derive(Default)]
struct TrackInfo {
    title: String,
    artist: String,
    paused: bool,
    last_opened: Option<Instant>,
    last_paused: Option<bool>,
}

fn emit_cmd(app: &AppHandle, cmd: &str) {
    let _ = app.emit_to("main", "ytmr:command", json!({ "cmd": cmd }));
}

fn is_valid_hex_color(s: &str) -> bool {
    (s.len() == 4 || s.len() == 7)
        && s.starts_with('#')
        && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

fn apply_rounded_corners(win: &tauri::WebviewWindow) {
    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = win.hwnd() {
        #[link(name = "dwmapi")]
        extern "system" {
            fn DwmSetWindowAttribute(
                hwnd: isize,
                dw_attribute: u32,
                pv_attribute: *const u32,
                cb_attribute: u32,
            ) -> i32;
        }
        let preference: u32 = 2; // DWMWCP_ROUND
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd.0 as isize,
                33, // DWMWA_WINDOW_CORNER_PREFERENCE
                &preference as *const u32,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = win;
}

pub fn get_tray_state_json(app: &AppHandle) -> Value {
    let (title, artist, paused) = app
        .try_state::<TrayTrackState>()
        .and_then(|s| {
            s.inner
                .lock()
                .ok()
                .map(|g| (g.title.clone(), g.artist.clone(), g.paused))
        })
        .unwrap_or_default();

    let cfg = app.state::<ConfigState>();
    let new_design_enabled = cfg.get_bool("plugins.newDesign.enabled", false);
    let (design_enabled, preset) = if new_design_enabled {
        (
            true,
            cfg.get_path("plugins.newDesign.preset")
                .as_str()
                .unwrap_or("oled")
                .to_string(),
        )
    } else {
        (
            cfg.get_bool("plugins.customCss.enabled", false),
            cfg.get_path("plugins.customCss.preset")
                .as_str()
                .unwrap_or("none")
                .to_string(),
        )
    };
    let effective_preset = if design_enabled {
        preset
    } else {
        "none".to_string()
    };
    let accent_raw = if effective_preset == "gruvbox" {
        cfg.get_path("system.gruvboxAccent")
            .as_str()
            .unwrap_or("#fabd2f")
            .trim()
            .to_string()
    } else {
        cfg.get_path("system.accentColor")
            .as_str()
            .unwrap_or("#eaddff")
            .trim()
            .to_string()
    };
    let accent = if is_valid_hex_color(&accent_raw) {
        accent_raw
    } else if effective_preset == "gruvbox" {
        "#fabd2f".to_string()
    } else {
        "#eaddff".to_string()
    };
    let lang = cfg
        .get_path("system.language")
        .as_str()
        .unwrap_or("ru_RU")
        .to_string();

    json!({
        "title": title,
        "artist": artist,
        "paused": paused,
        "accent": accent,
        "preset": effective_preset,
        "lang": lang,
    })
}

pub fn ensure_tray_menu_window(app: &AppHandle) {
    if app.get_webview_window("tray-menu").is_some() {
        return;
    }

    let Ok(win) = WebviewWindowBuilder::new(app, "tray-menu", WebviewUrl::App("tray-menu.html".into()))
        .title("βeta Music Menu")
        .inner_size(MENU_W, MENU_H)
        .decorations(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .shadow(true)
        .visible(false)
        .focused(false)
        .background_color(tauri::window::Color(29, 27, 32, 255))
        .build()
    else {
        return;
    };

    apply_rounded_corners(&win);

    let win_clone = win.clone();
    let app_for_blur = app.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::Focused(false) = event {
            let too_soon = app_for_blur
                .try_state::<TrayTrackState>()
                .and_then(|s| s.inner.lock().ok().and_then(|g| g.last_opened))
                .is_some_and(|t| t.elapsed() < Duration::from_millis(250));
            if !too_soon {
                let _ = win_clone.hide();
            }
        }
    });
}

fn show_tray_menu_at(app: &AppHandle, win: &tauri::WebviewWindow, click_pos: PhysicalPosition<f64>) {
    if let Some(state) = app.try_state::<TrayTrackState>() {
        if let Ok(mut guard) = state.inner.lock() {
            guard.last_opened = Some(Instant::now());
        }
    }

    let state = get_tray_state_json(app);
    let _ = app.emit_to("tray-menu", "ytmr:tray-state", state);

    let target_monitor = win
        .available_monitors()
        .ok()
        .and_then(|list| {
            let cx = click_pos.x as i32;
            let cy = click_pos.y as i32;
            list.into_iter().find(|m| {
                let mp = m.position();
                let ms = m.size();
                cx >= mp.x
                    && cx < mp.x + ms.width as i32
                    && cy >= mp.y
                    && cy < mp.y + ms.height as i32
            })
        })
        .or_else(|| win.current_monitor().ok().flatten());

    let scale = target_monitor
        .as_ref()
        .map(|m| m.scale_factor())
        .unwrap_or_else(|| win.scale_factor().unwrap_or(1.0));
    let win_w = (MENU_W * scale) as i32;
    let win_h = (MENU_H * scale) as i32;
    let margin = (8.0 * scale) as i32;

    let mut x = click_pos.x as i32 - win_w / 2;
    let mut y = click_pos.y as i32 - win_h - margin;

    if let Some(monitor) = target_monitor {
        let mp = monitor.position();
        let ms = monitor.size();
        let min_x = mp.x + margin;
        let max_x = mp.x + ms.width as i32 - win_w - margin;
        let min_y = mp.y + margin;
        let max_y = mp.y + ms.height as i32 - win_h - margin;

        x = x.clamp(min_x, max_x.max(min_x));
        if y < min_y {
            y = click_pos.y as i32 + margin;
        }
        y = y.clamp(min_y, max_y.max(min_y));
    }

    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.set_always_on_top(true);
    let _ = win.show();
    let _ = win.set_focus();
}

fn toggle_tray_menu(app: &AppHandle, click_pos: PhysicalPosition<f64>) {
    let Some(win) = app.get_webview_window("tray-menu") else {
        let app_main = app.clone();
        let _ = app.run_on_main_thread(move || {
            ensure_tray_menu_window(&app_main);
            if let Some(created) = app_main.get_webview_window("tray-menu") {
                show_tray_menu_at(&app_main, &created, click_pos);
            }
        });
        return;
    };

    if win.is_visible().unwrap_or(false) {
        let _ = win.hide();
        return;
    }

    show_tray_menu_at(app, &win, click_pos);
}

pub fn handle_tray_action(app: &AppHandle, action: &str) {
    let hide_menu = || {
        if let Some(menu) = app.get_webview_window("tray-menu") {
            let _ = menu.hide();
        }
    };

    match action {
        "toggle-play" => emit_cmd(app, "toggle-play"),
        "next" => emit_cmd(app, "next"),
        "prev" => emit_cmd(app, "prev"),
        "plugins" => {
            hide_menu();
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
            emit_cmd(app, "open-hub");
        }
        "show" => {
            hide_menu();
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }
        "hide" => hide_menu(),
        "quit" => {
            app.state::<ConfigState>().flush_disk();
            crate::local_api::shutdown();
            for label in ["yt-player", "tray-menu", "auth"] {
                if let Some(w) = app.get_webview_window(label) {
                    let _ = w.close();
                }
            }
            app.exit(0);
        }
        _ => {}
    }
}

pub fn ensure_tray(app: &AppHandle) -> tauri::Result<()> {
    let cfg = app.state::<ConfigState>();
    let enabled = cfg.get_bool("system.tray", false);

    if let Some(existing) = app.tray_by_id("main-tray") {
        let _ = existing.set_visible(enabled);
        return Ok(());
    }
    if !enabled {
        return Ok(());
    }

    let icon = Image::from_bytes(TRAY_ICON_BYTES)?;

    TrayIconBuilder::with_id("main-tray")
        .icon(icon)
        .tooltip("βeta Music")
        .on_tray_icon_event(|tray, event| {
            let app = tray.app_handle();
            match event {
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } => {
                    let cfg = app.state::<ConfigState>();
                    if cfg.get_bool("system.trayClickPlayPause", false) {
                        emit_cmd(app, "toggle-play");
                    } else if let Some(win) = app.get_webview_window("main") {
                        let visible = win.is_visible().unwrap_or(false);
                        let minimized = win.is_minimized().unwrap_or(false);
                        if visible && !minimized {
                            let _ = win.hide();
                        } else {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                }
                TrayIconEvent::Click {
                    button: MouseButton::Right,
                    button_state: MouseButtonState::Up,
                    position,
                    ..
                } => {
                    toggle_tray_menu(app, position);
                }
                _ => {}
            }
        })
        .build(app)?;

    Ok(())
}

pub fn update_tray_track(app: &AppHandle, title: &str, artist: &str, paused: bool) {
    if let Some(state) = app.try_state::<TrayTrackState>() {
        if let Ok(mut guard) = state.inner.lock() {
            guard.title = title.to_string();
            guard.artist = artist.to_string();
            guard.paused = paused;
        }
    }
    set_tray_paused(app, paused);
    let _ = app.emit_to("tray-menu", "ytmr:tray-state", get_tray_state_json(app));
}

pub fn set_tray_paused(app: &AppHandle, paused: bool) {
    let Some(tray) = app.tray_by_id("main-tray") else {
        return;
    };
    if let Some(state) = app.try_state::<TrayTrackState>() {
        if let Ok(guard) = state.inner.lock() {
            if guard.last_paused == Some(paused) {
                return;
            }
        }
    }
    let icon = if paused {
        static PAUSED_ICON: std::sync::OnceLock<Option<Image<'static>>> = std::sync::OnceLock::new();
        PAUSED_ICON.get_or_init(|| Image::from_bytes(TRAY_PAUSED_ICON_BYTES).ok())
    } else {
        static PLAY_ICON: std::sync::OnceLock<Option<Image<'static>>> = std::sync::OnceLock::new();
        PLAY_ICON.get_or_init(|| Image::from_bytes(TRAY_ICON_BYTES).ok())
    };
    if let Some(img) = icon.as_ref() {
        if tray.set_icon(Some(img.clone())).is_ok() {
            if let Some(state) = app.try_state::<TrayTrackState>() {
                if let Ok(mut guard) = state.inner.lock() {
                    guard.last_paused = Some(paused);
                }
            }
        }
    }
}

pub fn set_tray_tooltip(app: &AppHandle, text: &str) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        let truncated: String = text.chars().take(127).collect();
        let _ = tray.set_tooltip(Some(&truncated));
    }
}
