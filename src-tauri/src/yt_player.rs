use crate::config::ConfigState;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

const TITLE_PREFIX: &str = "__YTMR__";

pub struct YtPlayerState {
    pub active_video_id: Mutex<String>,
    pub volume: Mutex<f64>,
    pub muted: Mutex<bool>,
    pub want_play: Mutex<bool>,
    pub seen_active: AtomicBool,
    pub load_gen: AtomicU64,
}

impl Default for YtPlayerState {
    fn default() -> Self {
        Self {
            active_video_id: Mutex::new(String::new()),
            volume: Mutex::new(0.8),
            muted: Mutex::new(false),
            want_play: Mutex::new(false),
            seen_active: AtomicBool::new(false),
            load_gen: AtomicU64::new(0),
        }
    }
}

fn is_valid_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn sanitize_volume(v: f64, fallback: f64) -> f64 {
    if v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        fallback.clamp(0.0, 1.0)
    }
}

const INIT_SCRIPT: &str = r#"
(function() {
  if (window !== window.top) return;
  if (window.__ytmrInstalled) return;
  window.__ytmrInstalled = true;

  // 1. Suppress beforeunload / unload / modal dialogs in the hidden player window
  try {
    var origAdd = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function(type, listener, options) {
      if (type === 'beforeunload' || type === 'unload') return;
      return origAdd.call(this, type, listener, options);
    };
  } catch (_) {}
  try {
    window.addEventListener('beforeunload', function(e) {
      e.stopImmediatePropagation();
    }, true);
  } catch (_) {}
  try {
    Object.defineProperty(window, 'onbeforeunload', {
      get: function() { return null; },
      set: function() {},
      configurable: false
    });
  } catch (_) {}
  window.alert = function() {};
  window.confirm = function() { return false; };
  window.prompt = function() { return null; };
  window.open = function() { return null; };

  // Headless mode: disable visual rendering, animations, shadows, images & UI chrome
  // while keeping <video> mounted (1x1 transparent) so audio playback never stalls.
  // NOTE: initialization_script runs at DocumentCreation when head/documentElement may be null!
  function installHeadlessCss() {
    var root = document.head || document.documentElement;
    if (!root) return false;
    if (document.getElementById('__ytmr_headless_css')) return true;
    var style = document.createElement('style');
    style.id = '__ytmr_headless_css';
    style.textContent = [
      '*, *::before, *::after { animation: none !important; transition: none !important; box-shadow: none !important; text-shadow: none !important; backdrop-filter: none !important; filter: none !important; }',
      'html, body { margin: 0 !important; padding: 0 !important; width: 1px !important; height: 1px !important; overflow: hidden !important; background: #000 !important; }',
      'img, picture, canvas, svg, ytmusic-nav-bar, ytmusic-guide-renderer, ytmusic-player-bar, ytmusic-pivot-bar-renderer, ytmusic-browse-response, ytmusic-search-page, #guide, #side-panel, #contents, #tabs, #chips, ytmusic-popup-container, tp-yt-paper-dialog { display: none !important; }',
      'video { position: fixed !important; top: 0 !important; left: 0 !important; width: 1px !important; height: 1px !important; opacity: 0 !important; pointer-events: none !important; }'
    ].join('\n');
    root.appendChild(style);
    return true;
  }
  try {
    if (!installHeadlessCss()) {
      document.addEventListener('DOMContentLoaded', installHeadlessCss, { once: true });
      var cssTimer = setInterval(function() {
        if (installHeadlessCss()) clearInterval(cssTimer);
      }, 50);
    }
  } catch (_) {}

  var state = {
    wantPlay: false,
    volume: 0.8,
    muted: false,
    seekTo: null,
    videoId: '',
    qualityBoostedFor: ''
  };

  function getVid() {
    try {
      var u = new URL(location.href);
      return u.searchParams.get('v') || '';
    } catch (_) {
      return '';
    }
  }

  function getVideo() {
    return document.querySelector('video.html5-main-video') || document.querySelector('video');
  }

  function allMedia() {
    return document.querySelectorAll('video, audio');
  }

  function applyAudioState(v) {
    if (!v) return;
    try {
      if (Math.abs(v.volume - state.volume) > 0.01) v.volume = state.volume;
      if (v.muted !== state.muted) v.muted = state.muted;
    } catch (_) {}
  }

  function skipAds(v) {
    try {
      var player = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
      if (player && player.classList.contains('ad-showing')) {
        if (v && Number.isFinite(v.duration) && v.duration > 0) {
          v.currentTime = v.duration;
        }
        var btn = document.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button');
        if (btn) btn.click();
        return true;
      }
    } catch (_) {}
    return false;
  }

  function emit(v, endedOverride) {
    var vid = getVid();
    state.videoId = vid;
    var cur = (v && Number.isFinite(v.currentTime)) ? v.currentTime : 0;
    var dur = (v && Number.isFinite(v.duration) && v.duration > 0) ? v.duration : 0;
    var paused = v ? Boolean(v.paused) : true;
    var nearEnd = dur > 5 && cur >= dur - 0.4;
    var ended = Boolean(endedOverride || (v && v.ended) || nearEnd);
    var payload = JSON.stringify({
      videoId: vid,
      currentTime: Math.round(cur * 2) / 2,
      duration: Math.round(dur),
      paused: paused,
      ended: ended,
      ready: Boolean(v && v.readyState >= 2)
    });
    var nextTitle = '__YTMR__' + payload;
    try {
      if (document.title !== nextTitle) {
        document.title = nextTitle;
      }
    } catch (_) {}
  }

  function minimizeVideoQuality() {
    try {
      var mp = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
      if (mp && typeof mp.setPlaybackQualityRange === 'function') {
        mp.setPlaybackQualityRange('tiny', 'small');
      }
      if (mp && typeof mp.setPlaybackQuality === 'function') {
        mp.setPlaybackQuality('tiny');
      }
    } catch (_) {}
  }

  window.__ytmr = {
    configure: function(opts) {
      if (!opts) return;
      if (typeof opts.volume === 'number' && Number.isFinite(opts.volume)) {
        state.volume = Math.max(0, Math.min(1, opts.volume));
      }
      if (typeof opts.muted === 'boolean') state.muted = opts.muted;
      if (typeof opts.wantPlay === 'boolean') state.wantPlay = opts.wantPlay;
      if (typeof opts.seekTo === 'number' && Number.isFinite(opts.seekTo) && opts.seekTo >= 0) {
        state.seekTo = opts.seekTo;
      }
      var v = getVideo();
      applyAudioState(v);
      if (state.wantPlay && v && v.paused && !v.ended && getVid()) {
        v.play().catch(function() {});
      }
    },
    play: function() {
      state.wantPlay = true;
      var v = getVideo();
      if (v) {
        applyAudioState(v);
        v.play().catch(function() {});
        emit(v, false);
      }
    },
    pause: function() {
      state.wantPlay = false;
      var list = allMedia();
      for (var i = 0; i < list.length; i++) {
        try { list[i].pause(); } catch (_) {}
      }
      emit(getVideo(), false);
    },
    seek: function(sec) {
      var s = Number(sec);
      if (!Number.isFinite(s) || s < 0) return;
      var v = getVideo();
      if (v && Number.isFinite(v.duration) && v.duration > 0) {
        v.currentTime = Math.min(v.duration, s);
        emit(v, false);
      } else {
        state.seekTo = s;
      }
    },
    setVolume: function(vol, muted) {
      if (typeof vol === 'number' && Number.isFinite(vol)) {
        state.volume = Math.max(0, Math.min(1, vol));
      }
      if (typeof muted === 'boolean') state.muted = muted;
      applyAudioState(getVideo());
    },
    stop: function() {
      state.wantPlay = false;
      state.muted = true;
      var list = allMedia();
      for (var i = 0; i < list.length; i++) {
        try {
          list[i].muted = true;
          list[i].pause();
          list[i].currentTime = 0;
        } catch (_) {}
      }
      emit(getVideo(), false);
    }
  };

  setInterval(function() {
    try { installHeadlessCss(); } catch (_) {}
    var v = getVideo();
    if (!v) {
      if (getVid()) emit(null, false);
      return;
    }
    var ad = skipAds(v);
    applyAudioState(v);
    var curVid = getVid();
    if (curVid && state.qualityBoostedFor !== curVid) {
      state.qualityBoostedFor = curVid;
      minimizeVideoQuality();
    }

    if (state.seekTo !== null && Number.isFinite(v.duration) && v.duration > 0) {
      v.currentTime = Math.min(v.duration, state.seekTo);
      state.seekTo = null;
    }

    if (!ad) {
      if (state.wantPlay && v.paused && !v.ended && getVid()) {
        v.play().catch(function() {});
      } else if (!state.wantPlay && !v.paused) {
        v.pause();
      }
    }

    emit(v, false);
  }, 500);
})();
"#;

fn ensure_window(
    app: &AppHandle,
    cfg: &ConfigState,
    start_url: &str,
) -> Result<(tauri::WebviewWindow, bool), String> {
    if let Some(existing) = app.get_webview_window("yt-player") {
        return Ok((existing, false));
    }

    let url: tauri::Url = start_url
        .parse()
        .map_err(|e| format!("bad_yt_player_url: {e}"))?;

    let proxy_cfg = cfg
        .get_path("system.proxy")
        .as_str()
        .unwrap_or("system")
        .trim()
        .to_string();

    let app_emit = app.clone();
    let last_logged_vid = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
    let mut builder = WebviewWindowBuilder::new(app, "yt-player", WebviewUrl::External(url))
        .title("βeta Music Player")
        .inner_size(1.0, 1.0)
        .visible(false)
        .skip_taskbar(true)
        .focused(false)
        .initialization_script(INIT_SCRIPT)
        .on_document_title_changed(move |win, title| {
            let on_ytm = win.url().ok().is_some_and(|u| {
                let host = u.host_str().unwrap_or("");
                host == "music.youtube.com" || host.ends_with(".music.youtube.com")
            });
            if !on_ytm {
                return;
            }
            let Some(raw) = title.strip_prefix(TITLE_PREFIX) else {
                return;
            };
            let val = match serde_json::from_str::<Value>(raw) {
                Ok(v) => v,
                Err(e) => {
                    eprintln!("[yt-player] state JSON parse error: {e}");
                    return;
                }
            };
            let st = app_emit.state::<YtPlayerState>();
            let active = st
                .active_video_id
                .lock()
                .map(|g| g.clone())
                .unwrap_or_default();
            if active.is_empty() {
                return;
            }
            if let Some(ev_vid) = val.get("videoId").and_then(Value::as_str) {
                if !ev_vid.is_empty() && ev_vid == active {
                    st.seen_active.store(true, Ordering::SeqCst);
                } else if !ev_vid.is_empty() && ev_vid != active {
                    // Ignore stale ticks emitted by the previous page while location.replace() is still navigating.
                    if !st.seen_active.load(Ordering::SeqCst) {
                        return;
                    }
                    // YouTube Music auto-advanced past our track: tell main it ended so OUR queue advances
                    let ended_ev = json!({
                        "videoId": active,
                        "currentTime": 0,
                        "duration": 0,
                        "paused": true,
                        "ended": true,
                        "ready": false
                    });
                    let _ = app_emit.emit_to("main", "ytmr:yt-state", ended_ev);
                    return;
                }
            }
            if let Ok(mut last) = last_logged_vid.lock() {
                if *last != active && val.get("duration").and_then(Value::as_f64).unwrap_or(0.0) > 0.0 {
                    *last = active.clone();
                    crate::innertube::plog("YTPLAYER", &format!("synced vid={active} dur={}", val.get("duration").unwrap_or(&Value::Null)));
                }
            }
            if let Err(e) = app_emit.emit_to("main", "ytmr:yt-state", val) {
                eprintln!("[yt-player] emit error: {e}");
            }
        });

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

    let win = builder.build().map_err(|e| {
        eprintln!("[yt-player] build failed: {e}");
        format!("yt_player_window_error: {e}")
    })?;
    eprintln!("[yt-player] hidden window created for {start_url}");

    Ok((win, true))
}

#[tauri::command]
pub async fn ytmr_yt_load(
    app: AppHandle,
    cfg: State<'_, ConfigState>,
    yt: State<'_, YtPlayerState>,
    video_id: String,
    start_sec: Option<f64>,
    volume: Option<f64>,
    muted: Option<bool>,
) -> Result<Value, String> {
    if !is_valid_video_id(&video_id) {
        return Err("invalid_video_id".to_string());
    }

    let my_gen = yt.load_gen.fetch_add(1, Ordering::SeqCst) + 1;
    yt.seen_active.store(false, Ordering::SeqCst);
    let fallback_vol = yt.volume.lock().map(|g| *g).unwrap_or(0.8);
    let vol = sanitize_volume(volume.unwrap_or(fallback_vol), fallback_vol);
    let mut_flag = muted.unwrap_or_else(|| yt.muted.lock().map(|g| *g).unwrap_or(false));
    let seek = start_sec.filter(|s| s.is_finite() && *s > 0.0);

    if let Ok(mut g) = yt.active_video_id.lock() {
        *g = video_id.clone();
    }
    if let Ok(mut g) = yt.volume.lock() {
        *g = vol;
    }
    if let Ok(mut g) = yt.muted.lock() {
        *g = mut_flag;
    }
    if let Ok(mut g) = yt.want_play.lock() {
        *g = true;
    }

    let watch_url = format!("https://music.youtube.com/watch?v={video_id}");
    let url_json = serde_json::to_string(&watch_url).unwrap_or_else(|_| "\"\"".to_string());
    let seek_js = seek
        .map(|s| s.to_string())
        .unwrap_or_else(|| "null".to_string());

    let (win, created) = ensure_window(&app, &cfg, &watch_url)?;
    crate::innertube::plog("YTPLAYER", &format!("load gen={my_gen} vid={video_id} created={created} seek={seek_js}"));

    if !created {
        let js_nav = format!(
            "document.querySelectorAll('video,audio').forEach(function(m){{try{{m.muted=true;m.pause();}}catch(_){{}}}});\
             if(window.__ytmr)window.__ytmr.configure({{wantPlay:false,volume:{vol},muted:true,seekTo:{seek_js}}});\
             location.replace({url_json});"
        );
        let _ = win.eval(&js_nav);
    }

    // Apply desired play/volume config once the new page finishes bootstrapping,
    // strictly guarded by load_gen & want_play so stale threads never hijack playback.
    // Only send seekTo once so we never jump back if the user already scrubbed.
    let app_cfg = app.clone();
    let win_cfg = win.clone();
    tauri::async_runtime::spawn(async move {
        let mut seek_sent = false;
        for ms in [400u64, 1000, 1800, 3000, 5000, 8000] {
            tokio::time::sleep(std::time::Duration::from_millis(ms)).await;
            let st = app_cfg.state::<YtPlayerState>();
            if st.load_gen.load(Ordering::SeqCst) != my_gen {
                return;
            }
            let want = st.want_play.lock().map(|g| *g).unwrap_or(false);
            if !want {
                return;
            }
            let cur_vol = st.volume.lock().map(|g| *g).unwrap_or(vol);
            let cur_mut = st.muted.lock().map(|g| *g).unwrap_or(mut_flag);
            let js = if !seek_sent && seek_js != "null" {
                seek_sent = true;
                format!(
                    "window.__ytmr && window.__ytmr.configure({{wantPlay:true,volume:{cur_vol},muted:{cur_mut},seekTo:{seek_js}}});"
                )
            } else {
                format!(
                    "window.__ytmr && window.__ytmr.configure({{wantPlay:true,volume:{cur_vol},muted:{cur_mut}}});"
                )
            };
            let _ = win_cfg.eval(&js);
            crate::innertube::plog("YTPLAYER", &format!("cfg gen={my_gen} after={ms}ms"));
        }
    });

    Ok(json!({ "ok": true, "videoId": video_id, "gen": my_gen }))
}

#[tauri::command]
pub fn ytmr_yt_play(app: AppHandle, yt: State<'_, YtPlayerState>) -> Value {
    if let Ok(mut g) = yt.want_play.lock() {
        *g = true;
    }
    if let Some(win) = app.get_webview_window("yt-player") {
        let _ = win.eval("window.__ytmr && window.__ytmr.play();");
    }
    json!({ "ok": true })
}

#[tauri::command]
pub fn ytmr_yt_pause(app: AppHandle, yt: State<'_, YtPlayerState>) -> Value {
    if let Ok(mut g) = yt.want_play.lock() {
        *g = false;
    }
    if let Some(win) = app.get_webview_window("yt-player") {
        let _ = win.eval(
            "document.querySelectorAll('video,audio').forEach(function(m){try{m.pause();}catch(_){}});\
             window.__ytmr && window.__ytmr.pause();",
        );
    }
    json!({ "ok": true })
}

#[tauri::command]
pub fn ytmr_yt_seek(app: AppHandle, sec: f64) -> Value {
    if sec.is_finite() && sec >= 0.0 {
        if let Some(win) = app.get_webview_window("yt-player") {
            let _ = win.eval(format!("window.__ytmr && window.__ytmr.seek({sec});"));
        }
    }
    json!({ "ok": true })
}

#[tauri::command]
pub fn ytmr_yt_volume(
    app: AppHandle,
    yt: State<'_, YtPlayerState>,
    volume: f64,
    muted: bool,
) -> Value {
    let fallback = yt.volume.lock().map(|g| *g).unwrap_or(0.8);
    let vol = sanitize_volume(volume, fallback);
    if let Ok(mut g) = yt.volume.lock() {
        *g = vol;
    }
    if let Ok(mut g) = yt.muted.lock() {
        *g = muted;
    }
    if let Some(win) = app.get_webview_window("yt-player") {
        let _ = win.eval(format!(
            "window.__ytmr && window.__ytmr.setVolume({vol}, {muted});"
        ));
    }
    json!({ "ok": true })
}

#[tauri::command]
pub fn ytmr_yt_stop(app: AppHandle, yt: State<'_, YtPlayerState>) -> Value {
    yt.load_gen.fetch_add(1, Ordering::SeqCst);
    yt.seen_active.store(false, Ordering::SeqCst);
    if let Ok(mut g) = yt.want_play.lock() {
        *g = false;
    }
    if let Ok(mut g) = yt.active_video_id.lock() {
        g.clear();
    }
    if let Some(win) = app.get_webview_window("yt-player") {
        let _ = win.eval(
            "document.querySelectorAll('video,audio').forEach(function(m){try{m.muted=true;m.pause();m.currentTime=0;}catch(_){}});\
             if(window.__ytmr)window.__ytmr.stop();\
             location.replace('about:blank');",
        );
    }
    json!({ "ok": true })
}
