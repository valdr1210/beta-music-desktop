use crate::auth::AuthState;
use crate::config::ConfigState;
use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Semaphore;

const WEB_REMIX_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const MAX_PROXY_TARGETS: usize = 16;
const MAX_PROXY_CONNS: usize = 12;
const MAX_PROXY_HEADER_BYTES: usize = 16 * 1024;
const PROXY_HEADER_TIMEOUT: Duration = Duration::from_secs(5);

static PLAYBACK_LOG_PATH: OnceLock<std::path::PathBuf> = OnceLock::new();
static PLAYBACK_LOG_START: OnceLock<Instant> = OnceLock::new();
static PLAYBACK_LOG_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
const MAX_PLAYBACK_LOG_BYTES: u64 = 256 * 1024;

pub(crate) fn init_playback_log(app: &AppHandle) {
    let _ = PLAYBACK_LOG_START.get_or_init(Instant::now);
    let _ = PLAYBACK_LOG_LOCK.get_or_init(|| Mutex::new(()));

    let exe_log = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.join("latest.log")))
        .filter(|p| {
            std::fs::OpenOptions::new()
                .create(true)
                .write(true)
                .truncate(true)
                .open(p)
                .is_ok()
        });

    let chosen = exe_log.or_else(|| {
        let base = app
            .path()
            .app_cache_dir()
            .or_else(|_| app.path().app_config_dir())
            .ok()?;
        let _ = std::fs::create_dir_all(&base);
        let p = base.join("latest.log");
        let _ = std::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(&p);
        Some(p)
    });

    if let Some(p) = chosen {
        let _ = PLAYBACK_LOG_PATH.set(p);
    }
    plog("APP", "latest.log initialized");
}

pub(crate) fn plog(tag: &str, msg: &str) {
    let ms = PLAYBACK_LOG_START
        .get_or_init(Instant::now)
        .elapsed()
        .as_millis();
    let line = format!("[{ms:>8}ms] [{tag}] {msg}\n");
    eprint!("{line}");
    let Some(path) = PLAYBACK_LOG_PATH.get() else {
        return;
    };
    let lock = PLAYBACK_LOG_LOCK.get_or_init(|| Mutex::new(()));
    let Ok(_g) = lock.lock() else {
        return;
    };
    let should_reset = std::fs::metadata(path)
        .map(|m| m.len() > MAX_PLAYBACK_LOG_BYTES)
        .unwrap_or(false);
    let mut opts = std::fs::OpenOptions::new();
    opts.create(true).write(true);
    if should_reset {
        opts.truncate(true);
    } else {
        opts.append(true);
    }
    if let Ok(mut f) = opts.open(path) {
        use std::io::Write;
        let _ = f.write_all(line.as_bytes());
    }
}

#[tauri::command]
pub fn ytmr_debug_log(msg: String) {
    let clean: String = msg.chars().take(500).collect();
    plog("JS", &clean);
}

#[derive(Clone)]
struct LiveYtDlp {
    bin: std::path::PathBuf,
    video_id: String,
    proxy_arg: Option<String>,
    cache_path: std::path::PathBuf,
}

const MAX_TRACK_BUFFERS: usize = 6;
const MAX_BUFFERED_TRACK_BYTES: u64 = 16 * 1024 * 1024;
const PREFETCH_BUFFER_BYTES: u64 = 256 * 1024;
const STREAM_WINDOW_BYTES: u64 = 512 * 1024;
const TRACK_BUFFER_CHUNK: u64 = 256 * 1024;
const IOS_SAFE_BYTE_LIMIT: u64 = 1048576; // YouTube IOS/ANDROID mobile URLs return HTTP 403 at >= 1 MB without PO Token
const MAX_CONCURRENT_PREFETCH: usize = 2;

struct TrackBufferState {
    data: Vec<u8>,
    target_bytes: u64,
    done: bool,
    failed: bool,
    pumping: bool,
    paused: bool,
    last_used: Instant,
    url: String,
    user_agent: String,
    upgraded: bool,
    upgrade_started: bool,
    upgrade_failed: bool,
}

struct TrackBuffer {
    video_id: String,
    total_len: u64,
    proxy_cfg: String,
    ytdlp_bin: Option<std::path::PathBuf>,
    ytdlp_proxy: Option<String>,
    state: Mutex<TrackBufferState>,
    progress_tx: tokio::sync::watch::Sender<(usize, bool, bool)>,
    upgrade_notify: Arc<tokio::sync::Notify>,
}

#[derive(Clone, Default)]
struct ProxyTarget {
    video_id: Option<String>,
    url: String,
    user_agent: String,
    mime_type: String,
    content_length: Option<u64>,
    client: Option<reqwest::Client>,
    local_path: Option<std::path::PathBuf>,
    live_ytdlp: Option<LiveYtDlp>,
    track_buffer: Option<Arc<TrackBuffer>>,
}

fn audio_cache_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let base = app
        .path()
        .app_cache_dir()
        .or_else(|_| app.path().app_config_dir().map(|d| d.join("cache")))
        .map_err(|e| format!("cache_dir_error: {e}"))?;
    let dir = base.join("audio-cache");
    std::fs::create_dir_all(&dir).map_err(|e| format!("cache_dir_create_error: {e}"))?;
    Ok(dir)
}

fn prune_audio_cache(dir: &std::path::Path, max_files: usize) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let now = std::time::SystemTime::now();
    let mut files: Vec<(std::time::SystemTime, std::path::PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
        if name.contains(".part.") {
            let age = meta
                .modified()
                .ok()
                .and_then(|m| now.duration_since(m).ok())
                .unwrap_or_default();
            if age > Duration::from_secs(600) {
                let _ = std::fs::remove_file(&p);
            }
            continue;
        }
        let ext = p.extension().and_then(|s| s.to_str());
        if ext != Some("m4a") && ext != Some("webm") {
            continue;
        }
        if let Ok(mtime) = meta.modified() {
            files.push((mtime, p));
        }
    }
    if files.len() <= max_files {
        return;
    }
    files.sort_by_key(|(t, _)| *t);
    let remove_count = files.len().saturating_sub(max_files);
    for (_, p) in files.into_iter().take(remove_count) {
        let _ = std::fs::remove_file(p);
    }
}

#[derive(Default)]
struct ProxyTargetStore {
    map: HashMap<String, ProxyTarget>,
    order: VecDeque<String>,
}

impl ProxyTargetStore {
    fn insert(&mut self, token: String, target: ProxyTarget) {
        if self.map.len() >= MAX_PROXY_TARGETS {
            if let Some(oldest) = self.order.pop_front() {
                self.map.remove(&oldest);
            }
        }
        self.order.push_back(token.clone());
        self.map.insert(token, target);
    }

    fn get(&self, token: &str) -> Option<ProxyTarget> {
        self.map.get(token).cloned()
    }

    fn set_mime(&mut self, token: &str, mime: &str) {
        if let Some(t) = self.map.get_mut(token) {
            t.mime_type = mime.to_string();
        }
    }
}

static STREAM_PROXY_INIT: OnceLock<Mutex<Option<u16>>> = OnceLock::new();
static PROXY_TARGETS: OnceLock<Mutex<ProxyTargetStore>> = OnceLock::new();
static ASYNC_CLIENT_CACHE: OnceLock<Mutex<Option<(String, reqwest::Client)>>> = OnceLock::new();
static STREAM_CLIENT_CACHE: OnceLock<Mutex<Option<(String, reqwest::Client)>>> = OnceLock::new();

#[derive(Clone)]
struct CachedResolvedStream {
    raw_url: String,
    ua: String,
    mime: String,
    duration_sec: u64,
    content_length: Option<u64>,
    source: &'static str,
    proxy_cfg: String,
    cached_at: Instant,
}

static RESOLVED_STREAM_CACHE: OnceLock<Mutex<HashMap<String, CachedResolvedStream>>> = OnceLock::new();
static TRACK_BUFFERS: OnceLock<Mutex<HashMap<String, Arc<TrackBuffer>>>> = OnceLock::new();
static PREFETCH_INFLIGHT: OnceLock<Mutex<std::collections::HashSet<String>>> = OnceLock::new();
static PREFETCH_SEM: OnceLock<Arc<Semaphore>> = OnceLock::new();
const RESOLVED_CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const RESOLVED_CACHE_MAX: usize = 32;

fn remove_track_buffer(video_id: &str) {
    if let Some(cell) = TRACK_BUFFERS.get() {
        if let Ok(mut guard) = cell.lock() {
            guard.remove(video_id);
        }
    }
}

fn mark_buffer_failed(buf: &TrackBuffer) {
    let len = {
        let Ok(mut st) = buf.state.lock() else {
            return;
        };
        st.failed = true;
        st.pumping = false;
        st.data.len()
    };
    let _ = buf.progress_tx.send((len, false, true));
    remove_track_buffer(&buf.video_id);
}

fn pause_other_track_buffers(keep_video_id: &str) {
    if let Some(cell) = TRACK_BUFFERS.get() {
        if let Ok(guard) = cell.lock() {
            for (vid, buf) in guard.iter() {
                if vid != keep_video_id {
                    if let Ok(mut st) = buf.state.lock() {
                        if st.pumping && !st.done {
                            st.paused = true;
                        }
                    }
                }
            }
        }
    }
}

fn get_or_create_track_buffer(
    video_id: &str,
    url: &str,
    user_agent: &str,
    total_len: u64,
    proxy_cfg: &str,
    is_mobile_capped: bool,
    ytdlp_bin: Option<std::path::PathBuf>,
    ytdlp_proxy: Option<String>,
) -> Option<Arc<TrackBuffer>> {
    if total_len == 0 || total_len > MAX_BUFFERED_TRACK_BYTES {
        return None;
    }
    let cell = TRACK_BUFFERS.get_or_init(|| Mutex::new(HashMap::new()));
    let mut guard = cell.lock().ok()?;
    if let Some(existing) = guard.get(video_id) {
        let reusable = existing.proxy_cfg == proxy_cfg
            && existing.total_len == total_len
            && !(existing.ytdlp_bin.is_none() && ytdlp_bin.is_some())
            && existing
                .state
                .lock()
                .map(|mut st| {
                    if st.failed {
                        false
                    } else {
                        st.last_used = Instant::now();
                        true
                    }
                })
                .unwrap_or(false);
        if reusable {
            return Some(existing.clone());
        }
        guard.remove(video_id);
    }
    if guard.len() >= MAX_TRACK_BUFFERS {
        let oldest = guard
            .iter()
            .min_by_key(|(_, b)| {
                b.state
                    .lock()
                    .map(|s| s.last_used)
                    .unwrap_or_else(|_| Instant::now())
            })
            .map(|(k, _)| k.clone());
        if let Some(k) = oldest {
            guard.remove(&k);
        }
    }
    let (progress_tx, _) = tokio::sync::watch::channel((0usize, false, false));
    let buf = Arc::new(TrackBuffer {
        video_id: video_id.to_string(),
        total_len,
        proxy_cfg: proxy_cfg.to_string(),
        ytdlp_bin,
        ytdlp_proxy,
        state: Mutex::new(TrackBufferState {
            data: Vec::with_capacity((total_len as usize).min(512 * 1024)),
            target_bytes: 0,
            done: false,
            failed: false,
            pumping: false,
            paused: false,
            last_used: Instant::now(),
            url: url.to_string(),
            user_agent: user_agent.to_string(),
            upgraded: !is_mobile_capped || total_len <= IOS_SAFE_BYTE_LIMIT,
            upgrade_started: false,
            upgrade_failed: false,
        }),
        progress_tx,
        upgrade_notify: Arc::new(tokio::sync::Notify::new()),
    });
    guard.insert(video_id.to_string(), buf.clone());
    Some(buf)
}

fn spawn_ytdlp_url_upgrade(buf: Arc<TrackBuffer>) {
    let Some(bin) = buf.ytdlp_bin.clone() else {
        return;
    };
    {
        let Ok(mut st) = buf.state.lock() else {
            return;
        };
        if st.upgraded || st.upgrade_started || st.upgrade_failed {
            return;
        }
        st.upgrade_started = true;
    }
    let proxy_arg = buf.ytdlp_proxy.clone();
    let vid = buf.video_id.clone();
    let proxy_cfg_key = buf.proxy_cfg.clone();
    let total_len = buf.total_len;
    tauri::async_runtime::spawn(async move {
        let started = Instant::now();
        let vid_for_cmd = vid.clone();
        plog("UPGRADE", &format!("START vid={vid} via yt-dlp"));
        let res = tauri::async_runtime::spawn_blocking(move || {
            let url = format!("https://www.youtube.com/watch?v={vid_for_cmd}");
            let mut cmd = std::process::Command::new(&bin);
            cmd.stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::piped())
                .stderr(std::process::Stdio::piped());
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x0800_0000);
            }
            if let Some(p) = proxy_arg {
                cmd.arg("--proxy").arg(p);
            }
            cmd.args([
                "-4",
                "--no-playlist",
                "--no-warnings",
                "--no-check-certificates",
                "-f",
                "140/bestaudio[ext=m4a]/bestaudio",
                "-g",
                "--",
            ])
            .arg(&url);
            let output = cmd.output().ok()?;
            if !output.status.success() {
                return None;
            }
            let out = String::from_utf8_lossy(&output.stdout);
            let line = out.lines().map(str::trim).find(|l| l.starts_with("https://"))?;
            let parsed = reqwest::Url::parse(line).ok()?;
            if !is_safe_redirect_url(&parsed) {
                return None;
            }
            Some(line.to_string())
        })
        .await
        .ok()
        .flatten();

        if let Some(new_url) = res {
            plog("UPGRADE", &format!("OK vid={vid} ms={}", started.elapsed().as_millis()));
            {
                let Ok(mut st) = buf.state.lock() else {
                    return;
                };
                st.url = new_url.clone();
                st.user_agent = WEB_REMIX_UA.to_string();
                st.upgraded = true;
            }
            put_cached_resolved(
                buf.video_id.clone(),
                CachedResolvedStream {
                    raw_url: new_url,
                    ua: WEB_REMIX_UA.to_string(),
                    mime: "audio/mp4".to_string(),
                    duration_sec: 0,
                    content_length: Some(total_len),
                    source: "ytdlp-url",
                    proxy_cfg: proxy_cfg_key,
                    cached_at: Instant::now(),
                },
            );
        } else {
            plog("UPGRADE", &format!("FAIL vid={vid} ms={}", started.elapsed().as_millis()));
            if let Ok(mut st) = buf.state.lock() {
                st.upgrade_failed = true;
            }
        }
        buf.upgrade_notify.notify_waiters();
    });
}

fn ensure_buffer_pump(buf: Arc<TrackBuffer>, client: reqwest::Client, want_bytes: u64) {
    let want = want_bytes.min(buf.total_len);
    let start_pos = {
        let Ok(mut st) = buf.state.lock() else {
            return;
        };
        st.last_used = Instant::now();
        st.paused = false;
        if want > st.target_bytes {
            st.target_bytes = want;
        }
        if st.done || st.failed || st.pumping || (st.data.len() as u64) >= st.target_bytes {
            return;
        }
        st.pumping = true;
        st.data.len() as u64
    };

    tauri::async_runtime::spawn(async move {
        let mut pos = start_pos;
        loop {
            let (target_now, cur_url, cur_ua, is_upgraded, upg_failed, has_ytdlp) = {
                let Ok(mut st) = buf.state.lock() else {
                    return;
                };
                if st.done || st.failed || st.paused || pos >= st.target_bytes || pos >= buf.total_len {
                    st.pumping = false;
                    if pos >= buf.total_len && !st.done {
                        st.done = true;
                        let _ = buf.progress_tx.send((st.data.len(), true, false));
                    }
                    plog("BUF", &format!("stop vid={} pos={pos} target={} done={} failed={} paused={}", buf.video_id, st.target_bytes, st.done, st.failed, st.paused));
                    return;
                }
                (
                    st.target_bytes.min(buf.total_len),
                    st.url.clone(),
                    st.user_agent.clone(),
                    st.upgraded,
                    st.upgrade_failed,
                    buf.ytdlp_bin.is_some(),
                )
            };

            // Before crossing the 1 MB IOS/ANDROID PO-token wall, wait for background yt-dlp URL upgrade!
            if pos >= IOS_SAFE_BYTE_LIMIT && !is_upgraded {
                if has_ytdlp && !upg_failed {
                    spawn_ytdlp_url_upgrade(buf.clone());
                    plog("BUF", &format!("WAIT_UPGRADE vid={} pos={pos}", buf.video_id));
                    let _ = tokio::time::timeout(Duration::from_secs(35), buf.upgrade_notify.notified()).await;
                    continue;
                }
                plog("BUF", &format!("CAP_1MB_NO_UPGRADE vid={} pos={pos}", buf.video_id));
                mark_buffer_failed(&buf);
                return;
            }

            let raw_end = (pos + TRACK_BUFFER_CHUNK - 1).min(target_now - 1);
            let end = if !is_upgraded && pos < IOS_SAFE_BYTE_LIMIT {
                raw_end.min(IOS_SAFE_BYTE_LIMIT - 1)
            } else {
                raw_end
            };
            let req_started = Instant::now();
            plog("BUF", &format!("GET vid={} range={pos}-{end} total={} upg={is_upgraded}", buf.video_id, buf.total_len));
            let mut resp = None;
            for attempt in 0..2 {
                match client
                    .get(&cur_url)
                    .header(reqwest::header::USER_AGENT, &cur_ua)
                    .header(reqwest::header::RANGE, format!("bytes={pos}-{end}"))
                    .send()
                    .await
                {
                    Ok(r)
                        if r.status() == reqwest::StatusCode::PARTIAL_CONTENT
                            || (pos == 0 && r.status() == reqwest::StatusCode::OK) =>
                    {
                        plog("BUF", &format!("HDR vid={} range={pos}-{end} HTTP={} attempt={attempt} ttfb={}ms", buf.video_id, r.status().as_u16(), req_started.elapsed().as_millis()));
                        resp = Some(r);
                        break;
                    }
                    Ok(r) => {
                        let code = r.status().as_u16();
                        plog("BUF", &format!("ERR vid={} range={pos}-{end} HTTP={code} attempt={attempt} ms={}", buf.video_id, req_started.elapsed().as_millis()));
                        if matches!(code, 403 | 410) {
                            invalidate_cached_resolved(&buf.video_id);
                            mark_buffer_failed(&buf);
                            return;
                        }
                        if attempt == 0 && r.status().is_server_error() {
                            tokio::time::sleep(Duration::from_millis(200)).await;
                            continue;
                        }
                        mark_buffer_failed(&buf);
                        return;
                    }
                    Err(e) => {
                        plog("BUF", &format!("NETERR vid={} range={pos}-{end} attempt={attempt} ms={} err={e}", buf.video_id, req_started.elapsed().as_millis()));
                        if attempt == 0 {
                            tokio::time::sleep(Duration::from_millis(200)).await;
                            continue;
                        }
                        mark_buffer_failed(&buf);
                        return;
                    }
                }
            }
            let Some(mut resp) = resp else {
                mark_buffer_failed(&buf);
                return;
            };

            let mut first_chunk_logged = false;
            while let Ok(Some(chunk)) = resp.chunk().await {
                if chunk.is_empty() {
                    continue;
                }
                if !first_chunk_logged {
                    first_chunk_logged = true;
                    plog("BUF", &format!("1ST vid={} range={pos}-{end} bytes={} first={}ms", buf.video_id, chunk.len(), req_started.elapsed().as_millis()));
                }
                let (new_len, is_done, is_paused) = {
                    let Ok(mut st) = buf.state.lock() else {
                        return;
                    };
                    let remaining = (buf.total_len as usize).saturating_sub(st.data.len());
                    let take = chunk.len().min(remaining);
                    if take > 0 {
                        st.data.extend_from_slice(&chunk[..take]);
                    }
                    let done = (st.data.len() as u64) >= buf.total_len;
                    if done {
                        st.done = true;
                        st.pumping = false;
                    } else if st.paused {
                        st.pumping = false;
                    }
                    (st.data.len(), done, st.paused)
                };
                let _ = buf.progress_tx.send((new_len, is_done, false));
                if is_done || is_paused {
                    plog("BUF", &format!("END vid={} loaded={new_len} done={is_done} paused={is_paused} ms={}", buf.video_id, req_started.elapsed().as_millis()));
                    return;
                }
            }

            let cur_len = {
                let Ok(st) = buf.state.lock() else {
                    return;
                };
                st.data.len() as u64
            };
            plog("BUF", &format!("CHUNK_DONE vid={} range={pos}-{end} loaded={cur_len} ms={}", buf.video_id, req_started.elapsed().as_millis()));
            if cur_len <= pos {
                mark_buffer_failed(&buf);
                return;
            }
            pos = cur_len;
        }
    });
}

fn get_cached_resolved(video_id: &str, proxy_cfg: &str) -> Option<CachedResolvedStream> {
    let cell = RESOLVED_STREAM_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    let mut guard = cell.lock().ok()?;
    if let Some(entry) = guard.get(video_id) {
        if entry.proxy_cfg == proxy_cfg && entry.cached_at.elapsed() < RESOLVED_CACHE_TTL {
            return Some(entry.clone());
        }
        guard.remove(video_id);
    }
    None
}

fn invalidate_cached_resolved(video_id: &str) {
    if let Some(cell) = RESOLVED_STREAM_CACHE.get() {
        if let Ok(mut guard) = cell.lock() {
            guard.remove(video_id);
        }
    }
}

fn put_cached_resolved(video_id: String, entry: CachedResolvedStream) {
    let cell = RESOLVED_STREAM_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(mut guard) = cell.lock() {
        guard.retain(|_, v| v.cached_at.elapsed() < RESOLVED_CACHE_TTL);
        if guard.len() >= RESOLVED_CACHE_MAX {
            if let Some(oldest) = guard
                .iter()
                .min_by_key(|(_, v)| v.cached_at)
                .map(|(k, _)| k.clone())
            {
                guard.remove(&oldest);
            }
        }
        guard.insert(video_id, entry);
    }
}

pub(crate) fn is_private_or_loopback_ip(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || v4.is_multicast()
        }
        std::net::IpAddr::V6(v6) => {
            v6.is_loopback() || v6.is_unspecified() || v6.is_multicast() || v6.is_unique_local()
        }
    }
}

pub(crate) fn is_safe_redirect_url(url: &reqwest::Url) -> bool {
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let host_lc = host.to_ascii_lowercase();
    if host_lc == "localhost" || host_lc.ends_with(".localhost") {
        return false;
    }
    if let Ok(ip) = host_lc.parse::<std::net::IpAddr>() {
        if is_private_or_loopback_ip(ip) {
            return false;
        }
    }
    true
}

pub(crate) fn safe_redirect_policy() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("too many redirects");
        }
        if !is_safe_redirect_url(attempt.url()) {
            return attempt.error("blocked unsafe redirect target");
        }
        attempt.follow()
    })
}

fn locale_from_cfg(cfg: &ConfigState) -> (&'static str, &'static str) {
    match cfg.get_path("system.language").as_str().unwrap_or("en_US") {
        "ru_RU" => ("ru", "RU"),
        "zh_CN" => ("zh-CN", "CN"),
        "zh_TW" => ("zh-TW", "TW"),
        "de_DE" => ("de", "DE"),
        "fr_FR" => ("fr", "FR"),
        "es_ES" => ("es", "ES"),
        "pt_BR" => ("pt-BR", "BR"),
        "ja_JP" => ("ja", "JP"),
        "ko_KR" => ("ko", "KR"),
        "it_IT" => ("it", "IT"),
        "pl_PL" => ("pl", "PL"),
        "tr_TR" => ("tr", "TR"),
        "uk_UA" => ("uk", "UA"),
        "ar_SA" => ("ar", "SA"),
        "hi_IN" => ("hi", "IN"),
        "id_ID" => ("id", "ID"),
        _ => ("en", "US"),
    }
}

fn web_remix_context(cfg: &ConfigState) -> Value {
    web_remix_context_for(cfg, false)
}

fn web_remix_context_for(cfg: &ConfigState, signed_in: bool) -> Value {
    let (hl, gl) = locale_from_cfg(cfg);
    let mut client = serde_json::Map::new();
    client.insert("clientName".to_string(), json!("WEB_REMIX"));
    client.insert("clientVersion".to_string(), json!("1.20250303.01.00"));
    client.insert("hl".to_string(), json!(hl));
    if !signed_in {
        client.insert("gl".to_string(), json!(gl));
    }
    json!({ "client": Value::Object(client) })
}

fn build_async_client(cfg: &ConfigState) -> Result<reqwest::Client, String> {
    get_or_build_client(cfg, &ASYNC_CLIENT_CACHE, Some(Duration::from_secs(25)), true)
}

fn build_stream_client(cfg: &ConfigState) -> Result<reqwest::Client, String> {
    get_or_build_client(cfg, &STREAM_CLIENT_CACHE, None, false)
}

pub fn warmup_client(cfg: &ConfigState) {
    let proxy_cfg = cfg
        .get_path("system.proxy")
        .as_str()
        .unwrap_or("system")
        .trim()
        .to_string();
    tauri::async_runtime::spawn(async move {
        let proxy_for_build = proxy_cfg.clone();
        let client = tauri::async_runtime::spawn_blocking(move || {
            let cell = ASYNC_CLIENT_CACHE.get_or_init(|| Mutex::new(None));
            let async_built = {
                let Ok(mut guard) = cell.lock() else {
                    return None;
                };
                if let Some((cached, c)) = guard.as_ref() {
                    if *cached == proxy_for_build {
                        Some(c.clone())
                    } else {
                        let built = build_client_with_timeout(&proxy_for_build, Some(Duration::from_secs(25)), true).ok()?;
                        *guard = Some((proxy_for_build.clone(), built.clone()));
                        Some(built)
                    }
                } else {
                    let built = build_client_with_timeout(&proxy_for_build, Some(Duration::from_secs(25)), true).ok()?;
                    *guard = Some((proxy_for_build.clone(), built.clone()));
                    Some(built)
                }
            };
            // Pre-build stream client too so first track doesn't pay client init
            let scell = STREAM_CLIENT_CACHE.get_or_init(|| Mutex::new(None));
            if let Ok(mut sg) = scell.lock() {
                if sg.as_ref().is_none_or(|(p, _)| *p != proxy_for_build) {
                    if let Ok(sc) = build_client_with_timeout(&proxy_for_build, None, false) {
                        *sg = Some((proxy_for_build, sc));
                    }
                }
            }
            async_built
        })
        .await
        .ok()
        .flatten();

        if let Some(c) = client {
            let c2 = c.clone();
            tauri::async_runtime::spawn(async move {
                let _ = c2
                    .head("https://www.youtube.com/generate_204")
                    .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
                    .timeout(Duration::from_secs(5))
                    .send()
                    .await;
            });
            let _ = c
                .head("https://music.youtube.com/generate_204")
                .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
                .timeout(Duration::from_secs(5))
                .send()
                .await;
        }
    });
}

fn get_or_build_client(
    cfg: &ConfigState,
    cache: &OnceLock<Mutex<Option<(String, reqwest::Client)>>>,
    total_timeout: Option<Duration>,
    allow_gzip: bool,
) -> Result<reqwest::Client, String> {
    let proxy_cfg = cfg
        .get_path("system.proxy")
        .as_str()
        .unwrap_or("system")
        .trim()
        .to_string();

    let cell = cache.get_or_init(|| Mutex::new(None));
    let mut guard = cell
        .lock()
        .map_err(|_| "http_client_lock_poisoned".to_string())?;
    if let Some((cached_proxy, client)) = guard.as_ref() {
        if *cached_proxy == proxy_cfg {
            return Ok(client.clone());
        }
    }

    let client = build_client_with_timeout(&proxy_cfg, total_timeout, allow_gzip)?;
    *guard = Some((proxy_cfg, client.clone()));
    Ok(client)
}

fn build_client_with_timeout(
    proxy_cfg: &str,
    total_timeout: Option<Duration>,
    allow_gzip: bool,
) -> Result<reqwest::Client, String> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(12))
        .read_timeout(Duration::from_secs(30))
        .tcp_nodelay(true)
        .pool_max_idle_per_host(8)
        .redirect(safe_redirect_policy());
    if !allow_gzip {
        builder = builder.no_gzip();
    }
    if let Some(t) = total_timeout {
        builder = builder.timeout(t);
    }

    let lower = proxy_cfg.to_ascii_lowercase();
    if matches!(lower.as_str(), "off" | "none" | "direct") {
        builder = builder.no_proxy();
    } else if !proxy_cfg.is_empty() && lower != "system" {
        if let Ok(parsed) = tauri::Url::parse(proxy_cfg) {
            if matches!(parsed.scheme(), "http" | "https" | "socks5" | "socks5h") {
                if let Ok(proxy) = reqwest::Proxy::all(parsed.as_str()) {
                    builder = builder.proxy(proxy);
                }
            }
        }
    }

    builder.build().map_err(|e| format!("http_client_error: {e}"))
}

fn is_valid_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn pick_best_thumbnail(node: &Value) -> String {
    let Some(list) = node.as_array() else {
        return String::new();
    };
    list.iter()
        .max_by_key(|item| item.get("width").and_then(Value::as_u64).unwrap_or(0))
        .and_then(|item| item.get("url").and_then(Value::as_str))
        .unwrap_or("")
        .to_string()
}

fn join_runs_text(node: &Value) -> String {
    let Some(runs) = node.get("runs").and_then(Value::as_array) else {
        return String::new();
    };
    runs.iter()
        .filter_map(|r| r.get("text").and_then(Value::as_str))
        .collect::<Vec<_>>()
        .join("")
        .trim()
        .to_string()
}

fn parse_duration_sec(text: &str) -> u64 {
    let parts: Vec<u64> = text
        .trim()
        .split(':')
        .filter_map(|p| p.trim().parse::<u64>().ok())
        .collect();
    match parts.as_slice() {
        [m, s] => m * 60 + s,
        [h, m, s] => h * 3600 + m * 60 + s,
        _ => 0,
    }
}

fn extract_track_from_mrlir(item: &Value) -> Option<Value> {
    let m = item.get("musicResponsiveListItemRenderer")?;
    let video_id = m
        .pointer("/playlistItemData/videoId")
        .and_then(Value::as_str)
        .or_else(|| {
            m.pointer("/overlay/musicItemThumbnailOverlayRenderer/content/musicPlayButtonRenderer/playNavigationEndpoint/watchEndpoint/videoId")
                .and_then(Value::as_str)
        })?;
    if !is_valid_video_id(video_id) {
        return None;
    }

    let flex = m.get("flexColumns").and_then(Value::as_array)?;
    let title = flex
        .first()
        .and_then(|c| c.pointer("/musicResponsiveListItemFlexColumnRenderer/text"))
        .map(join_runs_text)
        .unwrap_or_default();
    if title.is_empty() {
        return None;
    }

    let mut artist = String::new();
    let mut album = String::new();
    let mut duration_text = String::new();

    if let Some(sub_runs) = flex
        .get(1)
        .and_then(|c| c.pointer("/musicResponsiveListItemFlexColumnRenderer/text/runs"))
        .and_then(Value::as_array)
    {
        // First pass: extract album directly from YouTube Music's own typed navigation endpoint
        for r in sub_runs {
            let page_type = r
                .pointer("/navigationEndpoint/browseEndpoint/browseEndpointContextSupportedConfigs/browseEndpointContextMusicConfig/pageType")
                .and_then(Value::as_str)
                .unwrap_or("");
            let bid = r
                .pointer("/navigationEndpoint/browseEndpoint/browseId")
                .and_then(Value::as_str)
                .unwrap_or("");
            if page_type == "MUSIC_PAGE_TYPE_ALBUM" || bid.starts_with("MPREb_") {
                if let Some(t) = r.get("text").and_then(Value::as_str).map(str::trim) {
                    if !t.is_empty() {
                        album = t.to_string();
                        break;
                    }
                }
            }
        }

        let raw_parts: Vec<String> = sub_runs
            .iter()
            .filter_map(|r| r.get("text").and_then(Value::as_str))
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != "•" && *s != "·")
            .map(ToString::to_string)
            .collect();

        // Filter out leading type labels like "Трек", "Песня", "Видео", "Song", "Video"
        let filtered: Vec<&str> = raw_parts
            .iter()
            .map(String::as_str)
            .filter(|s| !matches!(s.to_ascii_lowercase().as_str(), "song" | "video" | "single" | "ep" | "album" | "песня" | "трек" | "видео" | "сингл" | "альбом"))
            .collect();

        if let Some(first) = filtered.first() {
            artist = (*first).to_string();
        }
        for part in filtered.iter().skip(1) {
            if part.contains(':') && part.chars().all(|c| c.is_ascii_digit() || c == ':') {
                duration_text = (*part).to_string();
            } else if album.is_empty() {
                let p_lc = part.to_lowercase();
                let words: Vec<&str> = p_lc.split_whitespace().collect();
                let is_stats = (words.len() == 2 || words.len() == 3)
                    && words[0].chars().next().is_some_and(|c| c.is_ascii_digit())
                    && matches!(
                        *words.last().unwrap_or(&""),
                        "plays" | "views" | "listeners" | "likes" | "subscribers"
                    ) || p_lc.contains("просмотр")
                        || p_lc.contains("прослуш")
                        || p_lc.contains("подписч")
                        || p_lc.contains("лайк");
                if !is_stats {
                    album = (*part).to_string();
                }
            }
        }
    }

    if duration_text.is_empty() {
        if let Some(fixed) = m.get("fixedColumns").and_then(Value::as_array) {
            for col in fixed {
                let txt = col
                    .pointer("/musicResponsiveListItemFixedColumnRenderer/text")
                    .map(join_runs_text)
                    .unwrap_or_default();
                if txt.contains(':') && txt.chars().all(|c| c.is_ascii_digit() || c == ':') {
                    duration_text = txt;
                    break;
                }
            }
        }
    }

    let artwork = m
        .pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails")
        .map(pick_best_thumbnail)
        .unwrap_or_default();

    Some(json!({
        "videoId": video_id,
        "title": title,
        "artist": artist,
        "album": album,
        "duration": duration_text,
        "durationSec": parse_duration_sec(&duration_text),
        "artwork": artwork
    }))
}

fn collect_tracks(value: &Value, out: &mut Vec<Value>, seen: &mut std::collections::HashSet<String>, limit: usize) {
    if out.len() >= limit {
        return;
    }
    match value {
        Value::Object(map) => {
            if map.contains_key("musicResponsiveListItemRenderer") {
                if let Some(track) = extract_track_from_mrlir(value) {
                    if let Some(vid) = track.get("videoId").and_then(Value::as_str) {
                        if seen.insert(vid.to_string()) {
                            out.push(track);
                        }
                    }
                }
                return;
            }
            for v in map.values() {
                collect_tracks(v, out, seen, limit);
                if out.len() >= limit {
                    return;
                }
            }
        }
        Value::Array(arr) => {
            for v in arr {
                collect_tracks(v, out, seen, limit);
                if out.len() >= limit {
                    return;
                }
            }
        }
        _ => {}
    }
}

fn apply_ytm_auth(
    mut req: reqwest::RequestBuilder,
    auth: &AuthState,
) -> reqwest::RequestBuilder {
    req = req
        .header("X-Origin", "https://music.youtube.com")
        .header("X-YouTube-Client-Name", "67")
        .header("X-YouTube-Client-Version", "1.20250303.01.00");
    if let Some((cookie, authorization)) = auth.auth_headers() {
        req = req
            .header(reqwest::header::COOKIE, cookie)
            .header(reqwest::header::AUTHORIZATION, authorization)
            .header("X-Goog-AuthUser", "0");
    }
    req
}

async fn search_ytm(
    client: &reqwest::Client,
    cfg: &ConfigState,
    auth: &AuthState,
    query: &str,
    limit: usize,
) -> Result<Vec<Value>, String> {
    let body = json!({
        "context": web_remix_context(cfg),
        "query": query,
        "params": "EgWKAQIIAWoKEAMQBBAJEAoQBQ==" // Songs filter
    });

    let req = client
        .post("https://music.youtube.com/youtubei/v1/search?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, auth)
        .send()
        .await
        .map_err(|e| format!("search_failed: {e}"))?;

    if !res.status().is_success() {
        return Err(format!("search_http_{}", res.status().as_u16()));
    }

    let data: Value = res.json().await.map_err(|e| format!("search_json: {e}"))?;
    let mut tracks = Vec::new();
    let mut seen = std::collections::HashSet::new();
    collect_tracks(&data, &mut tracks, &mut seen, limit);

    // Fallback without songs filter if empty
    if tracks.is_empty() {
        let body_plain = json!({
            "context": web_remix_context(cfg),
            "query": query
        });
        let req2 = client
            .post("https://music.youtube.com/youtubei/v1/search?prettyPrint=false")
            .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
            .header("Origin", "https://music.youtube.com")
            .header("Referer", "https://music.youtube.com/")
            .json(&body_plain);
        if let Ok(r2) = apply_ytm_auth(req2, auth).send().await {
            if let Ok(d2) = r2.json::<Value>().await {
                collect_tracks(&d2, &mut tracks, &mut seen, limit);
            }
        }
    }

    Ok(tracks)
}

fn parse_byte_range(range_hdr: Option<&str>, total: u64) -> Option<(u64, u64)> {
    if total == 0 {
        return None;
    }
    let Some(r) = range_hdr else {
        return Some((0, total - 1));
    };
    let spec = r.trim().strip_prefix("bytes=")?;
    let (a, b) = spec.split_once('-')?;
    let a = a.trim();
    let b = b.trim();
    if a.is_empty() {
        // Suffix range bytes=-N
        let suffix = b.parse::<u64>().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = total.saturating_sub(suffix);
        return Some((start, total - 1));
    }
    let start = a.parse::<u64>().ok()?;
    let end = if b.is_empty() {
        total - 1
    } else {
        b.parse::<u64>().ok()?.min(total - 1)
    };
    if start >= total || start > end {
        return None;
    }
    Some((start, end))
}

fn proxy_header_value<'a>(req: &'a str, name: &str) -> Result<Option<&'a str>, ()> {
    let mut found = None;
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

async fn ensure_stream_proxy() -> Result<u16, String> {
    let cell = STREAM_PROXY_INIT.get_or_init(|| Mutex::new(None));
    if let Ok(g) = cell.lock() {
        if let Some(port) = *g {
            return Ok(port);
        }
    }

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("proxy_bind: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("proxy_addr: {e}"))?
        .port();

    let _ = PROXY_TARGETS.get_or_init(|| Mutex::new(ProxyTargetStore::default()));

    // Race-free commit: only the winner spawns the accept loop; loser drops its listener.
    if let Ok(mut g) = cell.lock() {
        if let Some(existing) = *g {
            return Ok(existing);
        }
        *g = Some(port);
    }

    let sem = Arc::new(Semaphore::new(MAX_PROXY_CONNS));
    tauri::async_runtime::spawn(async move {
        loop {
            let Ok((stream, _)) = listener.accept().await else {
                tokio::time::sleep(Duration::from_millis(25)).await;
                continue;
            };
            let Ok(permit) = sem.clone().try_acquire_owned() else {
                let mut s = stream;
                let _ = s
                    .write_all(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                    .await;
                continue;
            };
            tauri::async_runtime::spawn(async move {
                let _permit = permit;
                handle_proxy_connection(stream, port).await;
            });
        }
    });

    Ok(port)
}

async fn handle_proxy_connection(mut stream: TcpStream, port: u16) {
    let mut req_bytes = Vec::with_capacity(1024);
    let mut tmp = [0u8; 1024];
    let read_res = tokio::time::timeout(PROXY_HEADER_TIMEOUT, async {
        loop {
            let n = stream.read(&mut tmp).await?;
            if n == 0 {
                break;
            }
            req_bytes.extend_from_slice(&tmp[..n]);
            if req_bytes.len() > MAX_PROXY_HEADER_BYTES {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    "headers too large",
                ));
            }
            if req_bytes.windows(4).any(|w| w == b"\r\n\r\n") {
                break;
            }
        }
        Ok::<(), std::io::Error>(())
    })
    .await;

    if read_res.is_err() || matches!(read_res, Ok(Err(_))) || req_bytes.is_empty() {
        return;
    }

    let req_text = String::from_utf8_lossy(&req_bytes);
    let header_part = req_text.split("\r\n\r\n").next().unwrap_or(&req_text);

    // Host / Origin / Sec-Fetch-Site checks against DNS rebinding and drive-by requests
    let expected_host_ip = format!("127.0.0.1:{port}");
    let expected_host_lh = format!("localhost:{port}");
    match proxy_header_value(header_part, "host") {
        Ok(Some(h)) => {
            let hl = h.to_ascii_lowercase();
            if hl != expected_host_ip && hl != expected_host_lh {
                let _ = stream
                    .write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                    .await;
                return;
            }
        }
        _ => {
            let _ = stream
                .write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .await;
            return;
        }
    }
    let mut cors_hdr = String::new();
    if let Ok(Some(origin)) = proxy_header_value(header_part, "origin") {
        let ol = origin.to_ascii_lowercase();
        if ol != "http://tauri.localhost" && ol != "https://tauri.localhost" && ol != "tauri://localhost" {
            let _ = stream
                .write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .await;
            return;
        }
        cors_hdr = format!("Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\n");
    }

    let first_line = header_part.lines().next().unwrap_or("");
    let is_head = first_line.starts_with("HEAD ");
    let is_get = first_line.starts_with("GET ");
    if !is_head && !is_get {
        let _ = stream
            .write_all(b"HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            .await;
        return;
    }

    let path_part = first_line.split_whitespace().nth(1).unwrap_or("");
    let token = path_part
        .split_once('?')
        .and_then(|(_, q)| q.split('&').find_map(|kv| kv.strip_prefix("tok=")))
        .unwrap_or("")
        .to_string();

    let range_hdr = proxy_header_value(header_part, "range")
        .ok()
        .flatten()
        .map(ToString::to_string);

    let target = PROXY_TARGETS
        .get()
        .and_then(|m| m.lock().ok())
        .and_then(|g| g.get(&token));
    let Some(target) = target else {
        eprintln!("[ytmr-audio-proxy] 404 unknown token");
        let _ = stream
            .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            .await;
        return;
    };

    // Fast path: serve locally cached yt-dlp audio file with full Range support (zero 403, 0ms seek)
    if let Some(ref local_path) = target.local_path {
        use std::io::{Read, Seek, SeekFrom};
        let Ok(mut file) = std::fs::File::open(local_path) else {
            let _ = stream
                .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .await;
            return;
        };
        let total = file.metadata().map(|m| m.len()).unwrap_or(0);
        let Some((req_start, req_end)) = parse_byte_range(range_hdr.as_deref(), total) else {
            let h = format!(
                "HTTP/1.1 416 Range Not Satisfiable\r\n{cors_hdr}Content-Range: bytes */{total}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            );
            let _ = stream.write_all(h.as_bytes()).await;
            return;
        };
        let resp_len = req_end - req_start + 1;
        let status_line = if range_hdr.is_some() {
            "HTTP/1.1 206 Partial Content"
        } else {
            "HTTP/1.1 200 OK"
        };
        let mut head = format!(
            "{status_line}\r\n{cors_hdr}Content-Type: {}\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\nContent-Length: {resp_len}\r\n",
            target.mime_type
        );
        if range_hdr.is_some() {
            head.push_str(&format!("Content-Range: bytes {req_start}-{req_end}/{total}\r\n"));
        }
        head.push_str("Connection: close\r\n\r\n");
        if stream.write_all(head.as_bytes()).await.is_err() || is_head {
            return;
        }
        if file.seek(SeekFrom::Start(req_start)).is_err() {
            return;
        }
        let mut remaining = resp_len;
        let mut buf = vec![0u8; 64 * 1024];
        while remaining > 0 {
            let to_read = (remaining as usize).min(buf.len());
            match file.read(&mut buf[..to_read]) {
                Ok(0) => break,
                Ok(n) => {
                    if stream.write_all(&buf[..n]).await.is_err() {
                        break;
                    }
                    remaining -= n as u64;
                }
                Err(_) => break,
            }
        }
        return;
    }

    // Live first-byte streaming via yt-dlp stdout (tees into local cache on clean EOF)
    if let Some(live) = target.live_ytdlp.clone() {
        // Never spawn yt-dlp just to answer a HEAD probe
        if is_head {
            let head = format!(
                "HTTP/1.1 200 OK\r\n{cors_hdr}Content-Type: {}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",
                target.mime_type
            );
            let _ = stream.write_all(head.as_bytes()).await;
            return;
        }
        let (tx, mut rx) = tokio::sync::mpsc::channel::<Vec<u8>>(16);
        let cache_dir = live.cache_path.parent().map(|p| p.to_path_buf());
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let tmp_path = cache_dir
            .as_ref()
            .map(|d| d.join(format!(".{}-{}-{stamp}.part.webm", live.video_id, std::process::id())));
        let final_path = live.cache_path.clone();

        tauri::async_runtime::spawn_blocking(move || {
            use std::io::{Read, Write};
            let url = format!("https://www.youtube.com/watch?v={}", live.video_id);
            let mut cmd = std::process::Command::new(&live.bin);
            cmd.stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::piped())
                .stderr(std::process::Stdio::piped());
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
            }
            if let Some(p) = live.proxy_arg {
                cmd.arg("--proxy").arg(p);
            }
            cmd.args([
                "-4",
                "--no-playlist",
                "--no-warnings",
                "--no-progress",
                "--socket-timeout",
                "12",
                "--retries",
                "2",
                "-f",
                "bestaudio[ext=webm]/bestaudio",
                "-o",
                "-",
                "--",
            ])
            .arg(&url);

            let Ok(mut child) = cmd.spawn() else {
                eprintln!("[ytmr-audio-proxy] yt-dlp spawn failed for {}", live.video_id);
                return;
            };
            let Some(mut stdout) = child.stdout.take() else {
                let _ = child.kill();
                let _ = child.wait();
                return;
            };
            let stderr_thread = child.stderr.take().map(|mut se| {
                std::thread::spawn(move || {
                    let mut err_buf = String::new();
                    let _ = se.read_to_string(&mut err_buf);
                    err_buf
                })
            });
            let mut cache_file = tmp_path.as_ref().and_then(|p| std::fs::File::create(p).ok());
            let mut buf = vec![0u8; 32 * 1024];
            let mut completed = false;
            loop {
                match stdout.read(&mut buf) {
                    Ok(0) => {
                        completed = true;
                        break;
                    }
                    Ok(n) => {
                        let chunk = buf[..n].to_vec();
                        if let Some(f) = cache_file.as_mut() {
                            let _ = f.write_all(&chunk);
                        }
                        if tx.blocking_send(chunk).is_err() {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
            drop(cache_file);
            let ok_exit = if completed {
                child.wait().map(|s| s.success()).unwrap_or(false)
            } else {
                let _ = child.kill();
                let _ = child.wait();
                false
            };
            let err_buf = stderr_thread
                .and_then(|h| h.join().ok())
                .unwrap_or_default();
            if !ok_exit && completed {
                let last = err_buf.trim().lines().last().unwrap_or("unknown");
                eprintln!("[ytmr-audio-proxy] yt-dlp failed for {}: {last}", live.video_id);
            }
            if let Some(tp) = tmp_path {
                if completed && ok_exit {
                    if std::fs::rename(&tp, &final_path).is_err() {
                        let _ = std::fs::remove_file(&tp);
                    } else if let Some(cd) = cache_dir {
                        prune_audio_cache(&cd, 25);
                    }
                } else {
                    let _ = std::fs::remove_file(&tp);
                }
            }
        });

        let first = match tokio::time::timeout(Duration::from_secs(20), rx.recv()).await {
            Ok(Some(chunk)) => chunk,
            Ok(None) | Err(_) => {
                eprintln!("[ytmr-audio-proxy] yt-dlp first-byte timeout/empty");
                let _ = stream
                    .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                    .await;
                return;
            }
        };
        let head = format!(
            "HTTP/1.1 200 OK\r\n{cors_hdr}Content-Type: {}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",
            target.mime_type
        );
        if stream.write_all(head.as_bytes()).await.is_err() {
            return;
        }
        if stream.write_all(&first).await.is_err() {
            return;
        }
        while let Some(chunk) = rx.recv().await {
            if stream.write_all(&chunk).await.is_err() {
                break;
            }
        }
        return;
    }

    let Some(async_client) = target.client.clone() else {
        eprintln!("[ytmr-audio-proxy] missing client");
        return;
    };

    // Progressive in-memory TrackBuffer fast path:
    // Reuses a single upstream download across Chromium's multiple Range probes,
    // eliminates duplicate TLS handshakes, and makes prefetched tracks start in <10ms.
    if let Some(ref buf) = target.track_buffer {
        let total = buf.total_len;
        let Some((req_start, req_end)) = parse_byte_range(range_hdr.as_deref(), total) else {
            let h = format!(
                "HTTP/1.1 416 Range Not Satisfiable\r\n{cors_hdr}Content-Range: bytes */{total}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            );
            let _ = stream.write_all(h.as_bytes()).await;
            return;
        };
        if is_head {
            let head = format!(
                "HTTP/1.1 200 OK\r\n{cors_hdr}Content-Type: {}\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\nContent-Length: {total}\r\nConnection: close\r\n\r\n",
                target.mime_type
            );
            let _ = stream.write_all(head.as_bytes()).await;
            return;
        }

        let (cur_loaded, is_done, is_failed) = *buf.progress_tx.borrow();
        let px_started = Instant::now();
        // True sliding-window HTTP 206 streaming:
        // Never promise or pump the entire file at once. Cap each response to STREAM_WINDOW_BYTES
        // so Chromium plays immediately from the first chunk and requests more only as needed.
        let capped_end = req_end.min(req_start.saturating_add(STREAM_WINDOW_BYTES - 1));
        plog(
            "PROXY",
            &format!(
                "vid={} method={} range={:?} -> win={req_start}-{capped_end}/{total} buf={cur_loaded} done={is_done} failed={is_failed}",
                buf.video_id,
                if is_head { "HEAD" } else { "GET" },
                range_hdr.as_deref().unwrap_or("none")
            ),
        );
        if !is_failed && (is_done || req_start <= (cur_loaded as u64).saturating_add(TRACK_BUFFER_CHUNK)) {
            let pump_target = capped_end
                .saturating_add(1)
                .saturating_add(TRACK_BUFFER_CHUNK)
                .min(total);
            ensure_buffer_pump(buf.clone(), async_client.clone(), pump_target);
            let mut rx = buf.progress_tx.subscribe();
            let resp_len = capped_end - req_start + 1;
            let mut pos = req_start as usize;
            let end_inclusive = capped_end as usize;
            let mut header_sent = false;

            loop {
                let (loaded, done, failed) = *rx.borrow_and_update();
                if loaded > pos {
                    if !header_sent {
                        let head = format!(
                            "HTTP/1.1 206 Partial Content\r\n{cors_hdr}Content-Type: {}\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\nContent-Range: bytes {req_start}-{capped_end}/{total}\r\nContent-Length: {resp_len}\r\nConnection: close\r\n\r\n",
                            target.mime_type
                        );
                        if stream.write_all(head.as_bytes()).await.is_err() {
                            plog("PROXY", &format!("vid={} client_closed_hdr ms={}", buf.video_id, px_started.elapsed().as_millis()));
                            return;
                        }
                        plog("PROXY", &format!("vid={} hdr_sent win={req_start}-{capped_end} first={}ms", buf.video_id, px_started.elapsed().as_millis()));
                        header_sent = true;
                    }
                    let slice = {
                        let Ok(st) = buf.state.lock() else {
                            return;
                        };
                        if pos >= st.data.len() {
                            Vec::new()
                        } else {
                            let avail_end = st.data.len().min(end_inclusive + 1);
                            let take_end = avail_end.min(pos + 64 * 1024);
                            st.data[pos..take_end].to_vec()
                        }
                    };
                    if !slice.is_empty() {
                        if stream.write_all(&slice).await.is_err() {
                            plog("PROXY", &format!("vid={} client_abort pos={pos} ms={}", buf.video_id, px_started.elapsed().as_millis()));
                            return;
                        }
                        pos += slice.len();
                        if pos > end_inclusive {
                            plog("PROXY", &format!("vid={} win_done {req_start}-{capped_end} ms={}", buf.video_id, px_started.elapsed().as_millis()));
                            return;
                        }
                        continue;
                    }
                }
                if failed {
                    plog("PROXY", &format!("vid={} buf_failed pos={pos} hdr={header_sent} ms={}", buf.video_id, px_started.elapsed().as_millis()));
                    if !header_sent {
                        let _ = stream
                            .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                            .await;
                    }
                    return;
                }
                if done {
                    plog("PROXY", &format!("vid={} buf_done pos={pos} ms={}", buf.video_id, px_started.elapsed().as_millis()));
                    return;
                }
                if tokio::time::timeout(Duration::from_secs(40), rx.changed())
                    .await
                    .is_err()
                {
                    plog("PROXY", &format!("vid={} timeout pos={pos} ms={}", buf.video_id, px_started.elapsed().as_millis()));
                    if !header_sent {
                        let _ = stream
                            .write_all(b"HTTP/1.1 504 Gateway Timeout\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                            .await;
                    }
                    return;
                }
            }
        } else {
            plog("PROXY", &format!("vid={} FALLTHROUGH direct range={req_start}-{req_end}", buf.video_id));
        }
    }

    // YouTube IOS googlevideo URLs return 403 on open-ended Range ("bytes=0-")
    // or no-range requests; fetch them in bounded 2MB Range chunks to prevent
    // micro-stalls after the first few seconds of playback.
    if let Some(total) = target.content_length.filter(|n| *n > 0) {
        const CHUNK_SIZE: u64 = 512 * 1024;
        let Some((req_start, req_end)) = parse_byte_range(range_hdr.as_deref(), total) else {
            let h = format!(
                "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{total}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            );
            let _ = stream.write_all(h.as_bytes()).await;
            return;
        };
        let resp_len = req_end - req_start + 1;
        let mut pos = req_start;
        let mut header_sent = false;
        while pos <= req_end {
            let end = (pos + CHUNK_SIZE - 1).min(req_end);
            let mut resp = match async_client
                .get(&target.url)
                .header(reqwest::header::USER_AGENT, &target.user_agent)
                .header(reqwest::header::RANGE, format!("bytes={pos}-{end}"))
                .send()
                .await
            {
                Ok(r) if r.status() == reqwest::StatusCode::PARTIAL_CONTENT => r,
                Ok(r) if !header_sent && r.status() == reqwest::StatusCode::OK => {
                    let mut head = format!(
                        "HTTP/1.1 200 OK\r\n{cors_hdr}Content-Type: {}\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\n",
                        target.mime_type
                    );
                    if let Some(cl) = r.content_length() {
                        head.push_str(&format!("Content-Length: {cl}\r\n"));
                    }
                    head.push_str("Connection: close\r\n\r\n");
                    if stream.write_all(head.as_bytes()).await.is_err() || is_head {
                        return;
                    }
                    let mut r = r;
                    while let Ok(Some(chunk)) = r.chunk().await {
                        if stream.write_all(&chunk).await.is_err() {
                            return;
                        }
                    }
                    return;
                }
                Ok(r) => {
                    let code = r.status().as_u16();
                    eprintln!("[ytmr-audio-proxy] chunk {pos}-{end} HTTP {code}");
                    if matches!(code, 403 | 410) {
                        if let Some(ref vid) = target.video_id {
                            invalidate_cached_resolved(vid);
                        }
                    }
                    if !header_sent {
                        let _ = stream
                            .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                            .await;
                    }
                    break;
                }
                Err(e) => {
                    eprintln!("[ytmr-audio-proxy] chunk {pos}-{end} error: {e}");
                    if !header_sent {
                        let _ = stream
                            .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                            .await;
                    }
                    break;
                }
            };
            if !header_sent {
                let status_line = if range_hdr.is_some() {
                    "HTTP/1.1 206 Partial Content"
                } else {
                    "HTTP/1.1 200 OK"
                };
                let mut head = format!(
                    "{status_line}\r\n{cors_hdr}Content-Type: {}\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\nContent-Length: {resp_len}\r\n",
                    target.mime_type
                );
                if range_hdr.is_some() {
                    head.push_str(&format!("Content-Range: bytes {req_start}-{req_end}/{total}\r\n"));
                }
                head.push_str("Connection: close\r\n\r\n");
                if stream.write_all(head.as_bytes()).await.is_err() || is_head {
                    return;
                }
                header_sent = true;
            }
            loop {
                match resp.chunk().await {
                    Ok(Some(chunk)) => {
                        if stream.write_all(&chunk).await.is_err() {
                            return;
                        }
                    }
                    Ok(None) => break,
                    Err(e) => {
                        eprintln!("[ytmr-audio-proxy] chunk read error at {pos}-{end}: {e}");
                        return;
                    }
                }
            }
            pos = end + 1;
        }
        return;
    }

    let send_upstream = || {
        let mut req = if is_head {
            async_client.head(&target.url)
        } else {
            async_client.get(&target.url)
        }
        .header(reqwest::header::USER_AGENT, &target.user_agent);
        if let Some(r) = range_hdr.as_deref() {
            req = req.header(reqwest::header::RANGE, r);
        }
        req.send()
    };

    let mut resp = match send_upstream().await {
        Ok(r) if r.status().is_server_error() => {
            eprintln!("[ytmr-audio-proxy] upstream HTTP {}, retrying once", r.status().as_u16());
            tokio::time::sleep(Duration::from_millis(250)).await;
            match send_upstream().await {
                Ok(r2) => r2,
                Err(e) => {
                    eprintln!("[ytmr-audio-proxy] upstream retry error: {e}");
                    let _ = stream
                        .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                        .await;
                    return;
                }
            }
        }
        Ok(r) => r,
        Err(e) => {
            eprintln!("[ytmr-audio-proxy] upstream error: {e}, retrying once");
            tokio::time::sleep(Duration::from_millis(250)).await;
            match send_upstream().await {
                Ok(r2) => r2,
                Err(e2) => {
                    eprintln!("[ytmr-audio-proxy] upstream retry error: {e2}");
                    let _ = stream
                        .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                        .await;
                    return;
                }
            }
        }
    };

    let status = resp.status();
    let status_line = match status.as_u16() {
        206 => "HTTP/1.1 206 Partial Content",
        200 => "HTTP/1.1 200 OK",
        416 => "HTTP/1.1 416 Range Not Satisfiable",
        code => {
            eprintln!("[ytmr-audio-proxy] upstream HTTP {code}");
            let _ = stream
                .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .await;
            return;
        }
    };

    let upstream_mime = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.split(';').next().unwrap_or("").trim().to_string())
        .filter(|s| s.starts_with("audio/"));

    // For octet-stream upstreams (e.g. raw.githubusercontent.com uncut tracks which
    // may be fMP4/audio/mp4 instead of MP3), sniff the first chunk's magic bytes
    // before writing Content-Type and remember it on the token so subsequent Range
    // requests (which start mid-file with no header) keep the exact same MIME type.
    let is_start_of_file = match range_hdr.as_deref() {
        None => true,
        Some(r) => r.trim().starts_with("bytes=0-"),
    };
    let first_chunk = if !is_head && status.as_u16() != 416 && upstream_mime.is_none() && is_start_of_file {
        resp.chunk().await.ok().flatten()
    } else {
        None
    };

    let content_type = if let Some(m) = upstream_mime {
        m
    } else if let Some(sniffed) = first_chunk.as_deref().and_then(sniff_audio_mime) {
        if let Some(store) = PROXY_TARGETS.get() {
            if let Ok(mut g) = store.lock() {
                g.set_mime(&token, sniffed);
            }
        }
        sniffed.to_string()
    } else {
        target.mime_type.clone()
    };

    let mut head = format!(
        "{status_line}\r\n{cors_hdr}Content-Type: {content_type}\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\n"
    );
    if let Some(cr) = resp
        .headers()
        .get(reqwest::header::CONTENT_RANGE)
        .and_then(|v| v.to_str().ok())
    {
        head.push_str(&format!("Content-Range: {cr}\r\n"));
    }
    if let Some(cl) = resp.content_length() {
        head.push_str(&format!("Content-Length: {cl}\r\n"));
    }
    head.push_str("Connection: close\r\n\r\n");
    if stream.write_all(head.as_bytes()).await.is_err() || is_head || status.as_u16() == 416 {
        return;
    }
    if let Some(fc) = first_chunk {
        if stream.write_all(&fc).await.is_err() {
            return;
        }
    }

    while let Ok(Some(chunk)) = resp.chunk().await {
        if stream.write_all(&chunk).await.is_err() {
            break;
        }
    }
}

fn sniff_audio_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 8 && &bytes[4..8] == b"ftyp" {
        return Some("audio/mp4");
    }
    if bytes.len() >= 4 && bytes[0..4] == [0x1A, 0x45, 0xDF, 0xA3] {
        return Some("audio/webm");
    }
    if bytes.len() >= 4 && &bytes[0..4] == b"OggS" {
        return Some("audio/ogg");
    }
    if bytes.len() >= 4 && &bytes[0..4] == b"fLaC" {
        return Some("audio/flac");
    }
    if bytes.len() >= 3 && &bytes[0..3] == b"ID3" {
        return Some("audio/mpeg");
    }
    if bytes.len() >= 2 && bytes[0] == 0xFF && (bytes[1] & 0xE0) == 0xE0 {
        return Some("audio/mpeg");
    }
    None
}

fn find_object_by_key<'a>(node: &'a Value, key: &str) -> Option<&'a Value> {
    match node {
        Value::Object(map) => {
            if let Some(v) = map.get(key) {
                return Some(v);
            }
            for v in map.values() {
                if let Some(found) = find_object_by_key(v, key) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(arr) => {
            for v in arr {
                if let Some(found) = find_object_by_key(v, key) {
                    return Some(found);
                }
            }
            None
        }
        _ => None,
    }
}

fn extract_text_field(node: &Value) -> String {
    let joined = join_runs_text(node);
    if !joined.is_empty() {
        return joined;
    }
    node.get("simpleText")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string()
}

fn find_selected_account_item<'a>(node: &'a Value) -> Option<&'a Value> {
    fn walk<'a>(v: &'a Value, first_any: &mut Option<&'a Value>) -> Option<&'a Value> {
        match v {
            Value::Object(map) => {
                if let Some(item) = map.get("accountItemRenderer") {
                    if first_any.is_none() {
                        *first_any = Some(item);
                    }
                    if item.get("isSelected").and_then(Value::as_bool) == Some(true) {
                        return Some(item);
                    }
                }
                for child in map.values() {
                    if let Some(hit) = walk(child, first_any) {
                        return Some(hit);
                    }
                }
                None
            }
            Value::Array(arr) => {
                for child in arr {
                    if let Some(hit) = walk(child, first_any) {
                        return Some(hit);
                    }
                }
                None
            }
            _ => None,
        }
    }
    let mut fallback = None;
    walk(node, &mut fallback).or(fallback)
}

#[tauri::command]
pub async fn ytmr_account_info(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
) -> Result<Value, String> {
    if !auth.is_signed_in() {
        return Ok(json!({ "signedIn": false, "name": "", "handle": "", "avatarUrl": "" }));
    }
    let client = build_async_client(&cfg)?;
    let body = json!({ "context": web_remix_context_for(&cfg, true) });

    let mut name = String::new();
    let mut handle = String::new();
    let mut avatar_url = String::new();

    let req = client
        .post("https://music.youtube.com/youtubei/v1/account/account_menu?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    match apply_ytm_auth(req, &auth).send().await {
        Ok(res) if res.status().is_success() => {
            let data: Value = res.json().await.unwrap_or(Value::Null);
            if let Some(header) = find_object_by_key(&data, "activeAccountHeaderRenderer") {
                if let Some(v) = header.get("accountName") {
                    name = extract_text_field(v);
                }
                if let Some(v) = header.get("channelHandle").or_else(|| header.get("email")) {
                    handle = extract_text_field(v);
                }
                avatar_url = header
                    .pointer("/accountPhoto/thumbnails")
                    .map(pick_best_thumbnail)
                    .unwrap_or_default();
            } else {
                eprintln!("[ytmr_account_info] account_menu missing activeAccountHeaderRenderer");
            }
        }
        Ok(res) => {
            eprintln!("[ytmr_account_info] account_menu HTTP {}", res.status().as_u16());
        }
        Err(e) => {
            eprintln!("[ytmr_account_info] account_menu error: {e}");
        }
    }

    // Fallback to account/accounts_list when account_menu omitted profile fields
    if name.is_empty() || avatar_url.is_empty() {
        let req2 = client
            .post("https://music.youtube.com/youtubei/v1/account/accounts_list?prettyPrint=false")
            .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
            .header("Origin", "https://music.youtube.com")
            .header("Referer", "https://music.youtube.com/")
            .json(&body);
        if let Ok(res2) = apply_ytm_auth(req2, &auth).send().await {
            if res2.status().is_success() {
                let data2: Value = res2.json().await.unwrap_or(Value::Null);
                if let Some(item) = find_selected_account_item(&data2) {
                    if name.is_empty() {
                        if let Some(v) = item.get("accountName") {
                            name = extract_text_field(v);
                        }
                    }
                    if handle.is_empty() {
                        if let Some(v) = item
                            .get("channelHandle")
                            .or_else(|| item.get("accountByline"))
                            .or_else(|| item.get("email"))
                        {
                            handle = extract_text_field(v);
                        }
                    }
                    if avatar_url.is_empty() {
                        avatar_url = item
                            .pointer("/accountPhoto/thumbnails")
                            .map(pick_best_thumbnail)
                            .unwrap_or_default();
                    }
                }
            }
        }
    }

    if avatar_url.starts_with("//") {
        avatar_url = format!("https:{avatar_url}");
    }

    Ok(json!({
        "signedIn": true,
        "name": name,
        "handle": handle,
        "avatarUrl": avatar_url
    }))
}

#[tauri::command]
pub async fn ytmr_search_suggestions(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
    query: String,
) -> Result<Value, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(json!({ "suggestions": [], "tracks": [] }));
    }
    let client = build_async_client(&cfg)?;
    let body = json!({
        "context": web_remix_context(&cfg),
        "input": trimmed
    });
    let req = client
        .post("https://music.youtube.com/youtubei/v1/music/get_search_suggestions?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("suggestions_failed: {e}"))?;
    if !res.status().is_success() {
        return Ok(json!({ "suggestions": [], "tracks": [] }));
    }
    let data: Value = res.json().await.unwrap_or(Value::Null);

    let mut suggestions: Vec<String> = Vec::new();
    let mut tracks: Vec<Value> = Vec::new();
    let mut seen_tracks = std::collections::HashSet::new();

    if let Some(sections) = data.get("contents").and_then(Value::as_array) {
        for sec in sections {
            if let Some(items) = sec
                .pointer("/searchSuggestionsSectionRenderer/contents")
                .and_then(Value::as_array)
            {
                for item in items {
                    if let Some(q) = item
                        .pointer("/searchSuggestionRenderer/navigationEndpoint/searchEndpoint/query")
                        .and_then(Value::as_str)
                    {
                        if suggestions.len() < 6 && !suggestions.iter().any(|s| s == q) {
                            suggestions.push(q.to_string());
                        }
                    } else if item.get("musicResponsiveListItemRenderer").is_some()
                        && tracks.len() < 5
                    {
                        if let Some(track) = extract_track_from_mrlir(item) {
                            if let Some(vid) = track.get("videoId").and_then(Value::as_str) {
                                if seen_tracks.insert(vid.to_string()) {
                                    tracks.push(track);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    Ok(json!({ "suggestions": suggestions, "tracks": tracks }))
}

#[tauri::command]
pub async fn ytmr_search(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
    query: String,
    filter: Option<String>,
) -> Result<Value, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(json!({ "tracks": [] }));
    }
    let client = build_async_client(&cfg)?;
    let f = filter.unwrap_or_else(|| "songs".to_string());
    let params = match f.as_str() {
        "songs" => Some("EgWKAQIIAWoKEAMQBBAJEAoQBQ=="),
        "videos" => Some("EgWKAQIQAWoKEAMQBBAJEAoQBQ=="),
        "albums" => Some("EgWKAQIYAWoKEAMQBBAJEAoQBQ=="),
        "artists" => Some("EgWKAQIgAWoKEAMQBBAJEAoQBQ=="),
        "playlists" => Some("EgWKAQIoAWoKEAMQBBAJEAoQBQ=="),
        _ => None,
    };

    if matches!(f.as_str(), "albums" | "artists" | "playlists") {
        let mut body = json!({
            "context": web_remix_context(&cfg),
            "query": trimmed,
        });
        if let Some(p) = params {
            body["params"] = json!(p);
        }
        let req = client
            .post("https://music.youtube.com/youtubei/v1/search?prettyPrint=false")
            .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
            .header("Origin", "https://music.youtube.com")
            .header("Referer", "https://music.youtube.com/")
            .json(&body);
        let res = apply_ytm_auth(req, &auth)
            .send()
            .await
            .map_err(|e| format!("search_failed: {e}"))?;
        if !res.status().is_success() {
            return Err(format!("search_http_{}", res.status().as_u16()));
        }
        let data: Value = res.json().await.map_err(|e| format!("search_json: {e}"))?;
        let mut items = Vec::new();
        let mut seen = std::collections::HashSet::new();
        fn collect_browse_cards(
            v: &Value,
            out: &mut Vec<Value>,
            seen: &mut std::collections::HashSet<String>,
            limit: usize,
        ) {
            if out.len() >= limit { return; }
            match v {
                Value::Object(map) => {
                    if let Some(m) = map.get("musicResponsiveListItemRenderer") {
                        let bid = m
                            .pointer("/navigationEndpoint/browseEndpoint/browseId")
                            .and_then(Value::as_str);
                        if let Some(browse_id) = bid {
                            if !browse_id.is_empty() && seen.insert(browse_id.to_string()) {
                                let title = m
                                    .pointer("/flexColumns/0/musicResponsiveListItemFlexColumnRenderer/text")
                                    .map(join_runs_text)
                                    .unwrap_or_default();
                                let subtitle = m
                                    .pointer("/flexColumns/1/musicResponsiveListItemFlexColumnRenderer/text")
                                    .map(join_runs_text)
                                    .unwrap_or_default();
                                let artwork = m
                                    .pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails")
                                    .map(pick_best_thumbnail)
                                    .unwrap_or_default();
                                if !title.is_empty() {
                                    out.push(json!({
                                        "browseId": browse_id,
                                        "title": title,
                                        "subtitle": subtitle,
                                        "artwork": artwork
                                    }));
                                }
                            }
                        }
                        return;
                    }
                    for val in map.values() {
                        collect_browse_cards(val, out, seen, limit);
                        if out.len() >= limit { return; }
                    }
                }
                Value::Array(arr) => {
                    for val in arr {
                        collect_browse_cards(val, out, seen, limit);
                        if out.len() >= limit { return; }
                    }
                }
                _ => {}
            }
        }
        collect_browse_cards(&data, &mut items, &mut seen, 24);
        return Ok(json!({ "tracks": [], "items": items }));
    }

    let tracks = search_ytm(&client, &cfg, &auth, trimmed, 30).await?;
    Ok(json!({ "tracks": tracks, "items": [] }))
}

fn extract_browse_endpoint_from_button(btn: Option<&Value>) -> Option<(String, String)> {
    let be = btn?.pointer("/buttonRenderer/navigationEndpoint/browseEndpoint")
        .or_else(|| btn?.pointer("/browseEndpoint"))?;
    let bid = be.get("browseId").and_then(Value::as_str)?.trim();
    if bid.is_empty() {
        return None;
    }
    let params = be
        .get("params")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    Some((bid.to_string(), params))
}

fn extract_watch_video_from_button(btn: Option<&Value>) -> String {
    btn.and_then(|b| {
        b.pointer("/buttonRenderer/navigationEndpoint/watchEndpoint/videoId")
            .or_else(|| b.pointer("/navigationEndpoint/watchEndpoint/videoId"))
            .and_then(Value::as_str)
    })
    .filter(|id| is_valid_video_id(id))
    .unwrap_or("")
    .to_string()
}

fn extract_carousel_item(item: &Value) -> Option<Value> {
    let m = item.get("musicTwoRowItemRenderer")?;
    let title = m.get("title").map(join_runs_text).unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let subtitle = m.get("subtitle").map(join_runs_text).unwrap_or_default();
    let artwork = m
        .pointer("/thumbnailRenderer/musicThumbnailRenderer/thumbnail/thumbnails")
        .map(pick_best_thumbnail)
        .unwrap_or_default();

    let nav = m.get("navigationEndpoint");
    let browse_id = nav
        .and_then(|n| n.pointer("/browseEndpoint/browseId"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let video_id = nav
        .and_then(|n| n.pointer("/watchEndpoint/videoId"))
        .and_then(Value::as_str)
        .filter(|id| is_valid_video_id(id))
        .unwrap_or("")
        .to_string();
    let page_type = nav
        .and_then(|n| {
            n.pointer("/browseEndpoint/browseEndpointContextSupportedConfigs/browseEndpointContextMusicConfig/pageType")
        })
        .and_then(Value::as_str)
        .unwrap_or("");

    let aspect = m
        .get("aspectRatio")
        .and_then(Value::as_str)
        .unwrap_or("");

    let is_rect = aspect.contains("RECTANGLE");
    let kind = if page_type == "MUSIC_PAGE_TYPE_ARTIST" || browse_id.starts_with("UC") {
        "artist"
    } else if is_rect {
        "video"
    } else if !video_id.is_empty() && browse_id.is_empty() {
        "song"
    } else if page_type == "MUSIC_PAGE_TYPE_PLAYLIST" || browse_id.starts_with("VL") || browse_id.starts_with("PL") {
        "playlist"
    } else {
        "album"
    };

    if browse_id.is_empty() && video_id.is_empty() {
        return None;
    }

    Some(json!({
        "kind": kind,
        "title": title,
        "subtitle": subtitle,
        "artwork": artwork,
        "browseId": browse_id,
        "videoId": video_id,
        "isRound": kind == "artist",
        "isWide": is_rect
    }))
}

#[tauri::command]
pub async fn ytmr_browse(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
    browse_id: String,
    params: Option<String>,
) -> Result<Value, String> {
    let bid = browse_id.trim();
    if bid.is_empty() || bid.len() > 128 {
        return Err("invalid_browse_id".to_string());
    }
    let client = build_async_client(&cfg)?;
    let mut body = json!({
        "context": web_remix_context(&cfg),
        "browseId": bid
    });
    if let Some(p) = params.as_deref().map(str::trim).filter(|s| !s.is_empty() && s.len() <= 256) {
        if let Some(obj) = body.as_object_mut() {
            obj.insert("params".to_string(), Value::String(p.to_string()));
        }
    }
    let req = client
        .post("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Accept-Language", locale_from_cfg(&cfg).0)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("browse_failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("browse_http_{}", res.status().as_u16()));
    }
    let data: Value = res.json().await.map_err(|e| format!("browse_json: {e}"))?;

    let immersive_header = data.pointer("/header/musicImmersiveHeaderRenderer");
    let visual_header = data.pointer("/header/musicVisualHeaderRenderer");
    let detail_header = data.pointer("/header/musicDetailHeaderRenderer");
    let responsive_header = data.pointer("/contents/twoColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicResponsiveHeaderRenderer");

    let is_artist = bid.starts_with("UC")
        || immersive_header.is_some()
        || visual_header.is_some();
    let kind = if is_artist {
        "artist"
    } else if bid.starts_with("VL")
        || bid.starts_with("PL")
        || bid.starts_with("RD")
        || bid.starts_with("LM")
        || bid.starts_with("SE")
    {
        "playlist"
    } else {
        "album"
    };

    let header = immersive_header
        .or(visual_header)
        .or(detail_header)
        .or(responsive_header);

    let title = header
        .and_then(|h| h.get("title"))
        .map(join_runs_text)
        .unwrap_or_default();
    let subtitle = header
        .and_then(|h| h.get("subtitle"))
        .map(join_runs_text)
        .unwrap_or_default();
    let header_artist = header
        .and_then(|h| h.get("straplineTextOne"))
        .map(join_runs_text)
        .unwrap_or_default();
    let description = header
        .and_then(|h| h.get("description"))
        .map(join_runs_text)
        .unwrap_or_default();
    let subscribers = header
        .and_then(|h| {
            h.pointer("/subscriptionButton/subscribeButtonRenderer/longSubscriberCountText")
                .or_else(|| h.pointer("/subscriptionButton/subscribeButtonRenderer/subscriberCountText"))
                .or_else(|| h.pointer("/subscriptionButton/subscribeButtonRenderer/shortSubscriberCountText"))
        })
        .map(|v| {
            let s = join_runs_text(v);
            if !s.is_empty() {
                s
            } else {
                v.get("simpleText").and_then(Value::as_str).unwrap_or("").to_string()
            }
        })
        .unwrap_or_default();

    let banner = header
        .and_then(|h| {
            h.pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails")
        })
        .map(pick_best_thumbnail)
        .unwrap_or_default();
    let avatar = header
        .and_then(|h| {
            h.pointer("/foregroundThumbnail/musicThumbnailRenderer/thumbnail/thumbnails")
                .or_else(|| h.pointer("/thumbnail/croppedSquareThumbnailRenderer/thumbnail/thumbnails"))
        })
        .map(pick_best_thumbnail)
        .unwrap_or_default();
    let artwork = if is_artist {
        if !avatar.is_empty() { avatar.clone() } else { banner.clone() }
    } else if !banner.is_empty() {
        banner.clone()
    } else {
        avatar.clone()
    };

    let play_video_id = header
        .map(|h| extract_watch_video_from_button(h.get("playButton")))
        .unwrap_or_default();
    let radio_video_id = header
        .map(|h| extract_watch_video_from_button(h.get("startRadioButton")))
        .unwrap_or_default();

    let mut tracks = Vec::new();
    let mut seen_tracks = std::collections::HashSet::new();
    let mut top_tracks_title = String::new();
    let mut top_tracks_browse_id = String::new();
    let mut top_tracks_params = String::new();
    let mut shelves = Vec::new();

    let section_contents = data
        .pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
        .or_else(|| data.pointer("/contents/twoColumnBrowseResultsRenderer/secondaryContents/sectionListRenderer/contents"))
        .and_then(Value::as_array);

    if let Some(sections) = section_contents {
        for section in sections {
            if let Some(ms) = section.get("musicShelfRenderer") {
                if top_tracks_title.is_empty() {
                    top_tracks_title = ms.get("title").map(join_runs_text).unwrap_or_default();
                }
                if top_tracks_browse_id.is_empty() {
                    if let Some((b_id, b_params)) = extract_browse_endpoint_from_button(ms.get("bottomEndpoint"))
                        .or_else(|| extract_browse_endpoint_from_button(ms.pointer("/title/runs/0/navigationEndpoint")))
                    {
                        top_tracks_browse_id = b_id;
                        top_tracks_params = b_params;
                    }
                }
                if let Some(items) = ms.get("contents").and_then(Value::as_array) {
                    for item in items {
                        if let Some(t) = extract_track_from_mrlir(item) {
                            let vid = t.get("videoId").and_then(Value::as_str).unwrap_or("");
                            if !vid.is_empty() && seen_tracks.insert(vid.to_string()) {
                                tracks.push(t);
                            }
                        }
                    }
                }
            } else if let Some(cs) = section.get("musicCarouselShelfRenderer") {
                let shelf_title = cs
                    .pointer("/header/musicCarouselShelfBasicHeaderRenderer/title")
                    .map(join_runs_text)
                    .unwrap_or_default();
                let mut items = Vec::new();
                if let Some(raw_items) = cs.get("contents").and_then(Value::as_array) {
                    for raw in raw_items {
                        if let Some(parsed) = extract_carousel_item(raw) {
                            items.push(parsed);
                        }
                    }
                }
                if !items.is_empty() {
                    shelves.push(json!({
                        "title": shelf_title,
                        "items": items
                    }));
                }
            }
        }
    }

    if tracks.is_empty() {
        collect_tracks(&data, &mut tracks, &mut seen_tracks, 60);
    }

    Ok(json!({
        "browseId": bid,
        "kind": kind,
        "title": title,
        "artist": header_artist,
        "subtitle": subtitle,
        "description": description,
        "subscribers": subscribers,
        "artwork": artwork,
        "banner": banner,
        "avatar": avatar,
        "playVideoId": play_video_id,
        "radioVideoId": radio_video_id,
        "topTracksTitle": top_tracks_title,
        "topTracksBrowseId": top_tracks_browse_id,
        "topTracksParams": top_tracks_params,
        "tracks": tracks,
        "shelves": shelves
    }))
}

#[tauri::command]
pub async fn ytmr_home(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
) -> Result<Value, String> {
    let client = build_async_client(&cfg)?;
    let signed_in = auth.is_signed_in();
    let browse_id = if signed_in {
        "FEmusic_home"
    } else {
        "FEmusic_explore"
    };

    let body = json!({
        "context": web_remix_context(&cfg),
        "browseId": browse_id
    });

    let mut tracks = Vec::new();
    let mut seen = std::collections::HashSet::new();

    let req = client
        .post("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);

    match apply_ytm_auth(req, &auth).send().await {
        Ok(res) if res.status().is_success() => {
            if let Ok(data) = res.json::<Value>().await {
                collect_tracks(&data, &mut tracks, &mut seen, 30);
            }
        }
        Ok(res) => eprintln!("[ytmr_home] HTTP {}", res.status().as_u16()),
        Err(e) => eprintln!("[ytmr_home] request error: {e}"),
    }

    if tracks.is_empty() {
        let fallback_q = if locale_from_cfg(&cfg).0 == "ru" {
            "популярные треки"
        } else {
            "top songs"
        };
        tracks = search_ytm(&client, &cfg, &auth, fallback_q, 20)
            .await
            .unwrap_or_default();
    }

    Ok(json!({ "tracks": tracks, "signedIn": signed_in }))
}

fn collect_playlists(node: &Value, out: &mut Vec<Value>, seen: &mut std::collections::HashSet<String>) {
    if out.len() >= 40 {
        return;
    }
    match node {
        Value::Object(map) => {
            if let Some(item) = map.get("musicTwoRowItemRenderer") {
                if let Some(bid) = item
                    .pointer("/navigationEndpoint/browseEndpoint/browseId")
                    .and_then(Value::as_str)
                {
                    if (bid.starts_with("VL") || bid == "SE") && seen.insert(bid.to_string()) {
                        let title = item
                            .pointer("/title/runs")
                            .and_then(Value::as_array)
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|r| r.get("text").and_then(Value::as_str))
                                    .collect::<String>()
                            })
                            .unwrap_or_default();
                        let subtitle = item
                            .pointer("/subtitle/runs")
                            .and_then(Value::as_array)
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|r| r.get("text").and_then(Value::as_str))
                                    .collect::<String>()
                            })
                            .unwrap_or_default();
                        if !title.trim().is_empty() && bid != "VLLM" {
                            out.push(json!({
                                "browseId": bid,
                                "title": title.trim(),
                                "subtitle": subtitle.trim()
                            }));
                        }
                    }
                }
            }
            for v in map.values() {
                collect_playlists(v, out, seen);
            }
        }
        Value::Array(arr) => {
            for v in arr {
                collect_playlists(v, out, seen);
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub async fn ytmr_create_playlist(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
    title: String,
    description: Option<String>,
) -> Result<Value, String> {
    if !auth.is_signed_in() {
        return Err("not_signed_in".to_string());
    }
    let clean_title = title.trim();
    if clean_title.is_empty() || clean_title.chars().count() > 150 {
        return Err("invalid_playlist_title".to_string());
    }
    let clean_desc = description.unwrap_or_default().trim().chars().take(500).collect::<String>();
    let client = build_async_client(&cfg)?;
    let body = json!({
        "context": web_remix_context(&cfg),
        "title": clean_title,
        "description": clean_desc,
        "privacyStatus": "PRIVATE"
    });
    let req = client
        .post("https://music.youtube.com/youtubei/v1/playlist/create?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("create_playlist_failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("create_playlist_http_{}", res.status().as_u16()));
    }
    let data: Value = res.json().await.map_err(|e| format!("create_playlist_json: {e}"))?;
    let pid = data
        .get("playlistId")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    Ok(json!({ "ok": !pid.is_empty(), "playlistId": pid, "title": clean_title }))
}

#[tauri::command]
pub async fn ytmr_delete_playlist(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
    playlist_id: String,
) -> Result<Value, String> {
    if !auth.is_signed_in() {
        return Err("not_signed_in".to_string());
    }
    let raw = playlist_id.trim();
    let pid = raw.strip_prefix("VL").unwrap_or(raw);
    if pid.is_empty() || pid.len() > 128 || !pid.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err("invalid_playlist_id".to_string());
    }
    let client = build_async_client(&cfg)?;
    let body = json!({
        "context": web_remix_context(&cfg),
        "playlistId": pid
    });
    let req = client
        .post("https://music.youtube.com/youtubei/v1/playlist/delete?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("delete_playlist_failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("delete_playlist_http_{}", res.status().as_u16()));
    }
    Ok(json!({ "ok": true, "playlistId": pid }))
}

#[tauri::command]
pub async fn ytmr_add_to_playlist(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
    playlist_id: String,
    video_id: String,
) -> Result<Value, String> {
    if !auth.is_signed_in() {
        return Err("not_signed_in".to_string());
    }
    let raw = playlist_id.trim();
    let pid = raw.strip_prefix("VL").unwrap_or(raw);
    if pid.is_empty() || pid.len() > 128 || !pid.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err("invalid_playlist_id".to_string());
    }
    let vid = video_id.trim();
    if !is_valid_video_id(vid) {
        return Err("invalid_video_id".to_string());
    }
    let client = build_async_client(&cfg)?;
    let body = json!({
        "context": web_remix_context(&cfg),
        "playlistId": pid,
        "actions": [{
            "addedVideoId": vid,
            "action": "ACTION_ADD_VIDEO"
        }]
    });
    let req = client
        .post("https://music.youtube.com/youtubei/v1/browse/edit_playlist?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("add_to_playlist_failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("add_to_playlist_http_{}", res.status().as_u16()));
    }
    Ok(json!({ "ok": true, "playlistId": pid, "videoId": vid }))
}

#[tauri::command]
pub async fn ytmr_playlists(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
) -> Result<Value, String> {
    if !auth.is_signed_in() {
        return Ok(json!({ "playlists": [] }));
    }
    let client = build_async_client(&cfg)?;
    let body = json!({
        "context": web_remix_context(&cfg),
        "browseId": "FEmusic_liked_playlists"
    });
    let req = client
        .post("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Accept-Language", locale_from_cfg(&cfg).0)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("playlists_failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("playlists_http_{}", res.status().as_u16()));
    }
    let data: Value = res.json().await.map_err(|e| format!("playlists_json: {e}"))?;
    let mut playlists = Vec::new();
    let mut seen = std::collections::HashSet::new();
    collect_playlists(&data, &mut playlists, &mut seen);
    Ok(json!({ "playlists": playlists }))
}

#[tauri::command]
pub async fn ytmr_library(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
) -> Result<Value, String> {
    if !auth.is_signed_in() {
        return Err("not_signed_in".to_string());
    }
    let client = build_async_client(&cfg)?;
    let body = json!({
        "context": web_remix_context(&cfg),
        "browseId": "VLLM"
    });
    let req = client
        .post("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("library_failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("library_http_{}", res.status().as_u16()));
    }
    let data: Value = res.json().await.map_err(|e| format!("library_json: {e}"))?;
    let mut tracks = Vec::new();
    let mut seen = std::collections::HashSet::new();
    collect_tracks(&data, &mut tracks, &mut seen, 100);
    Ok(json!({ "tracks": tracks }))
}

#[tauri::command]
pub async fn ytmr_like_track(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
    video_id: String,
    liked: bool,
) -> Result<Value, String> {
    if !auth.is_signed_in() {
        return Err("not_signed_in".to_string());
    }
    if !is_valid_video_id(&video_id) {
        return Err("invalid_video_id".to_string());
    }
    let client = build_async_client(&cfg)?;
    let endpoint = if liked { "like/like" } else { "like/removelike" };
    let body = json!({
        "context": web_remix_context(&cfg),
        "target": {
            "videoId": video_id
        }
    });
    let req = client
        .post(format!("https://music.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false"))
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("like_failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("like_http_{}", res.status().as_u16()));
    }
    Ok(json!({ "ok": true, "liked": liked }))
}

#[tauri::command]
pub async fn ytmr_dislike_track(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
    video_id: String,
    disliked: bool,
) -> Result<Value, String> {
    if !auth.is_signed_in() {
        return Err("not_signed_in".to_string());
    }
    if !is_valid_video_id(&video_id) {
        return Err("invalid_video_id".to_string());
    }
    let client = build_async_client(&cfg)?;
    let endpoint = if disliked { "like/dislike" } else { "like/removelike" };
    let body = json!({
        "context": web_remix_context(&cfg),
        "target": {
            "videoId": video_id
        }
    });
    let req = client
        .post(format!("https://music.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false"))
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("dislike_failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("dislike_http_{}", res.status().as_u16()));
    }
    Ok(json!({ "ok": true, "disliked": disliked }))
}

#[tauri::command]
pub async fn ytmr_mix(
    cfg: State<'_, ConfigState>,
    auth: State<'_, AuthState>,
    video_id: String,
) -> Result<Value, String> {
    if !is_valid_video_id(&video_id) {
        return Err("invalid_video_id".to_string());
    }
    let client = build_async_client(&cfg)?;
    let body = json!({
        "context": web_remix_context(&cfg),
        "videoId": video_id,
        "playlistId": format!("RDAMVM{video_id}"),
        "isAudioOnly": true
    });
    let req = client
        .post("https://music.youtube.com/youtubei/v1/next?prettyPrint=false")
        .header(reqwest::header::USER_AGENT, WEB_REMIX_UA)
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&body);
    let res = apply_ytm_auth(req, &auth)
        .send()
        .await
        .map_err(|e| format!("mix_failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("mix_http_{}", res.status().as_u16()));
    }
    let data: Value = res.json().await.map_err(|e| format!("mix_json: {e}"))?;
    let mut tracks = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut seen_base_titles = std::collections::HashSet::new();

    fn base_title_key(title: &str) -> String {
        let mut s = title.to_lowercase();
        for marker in ["(", "["] {
            if let Some(pos) = s.find(marker) {
                let tail = &s[pos..];
                if ["remix", "ремикс", "speed up", "sped up", "slowed", "reverb", "nightcore", "live", "instrumental", "karaoke", "acoustic", "edit", "version", "ver."]
                    .iter()
                    .any(|kw| tail.contains(kw))
                {
                    s.truncate(pos);
                }
            }
        }
        s.chars()
            .filter(|c| c.is_alphanumeric() || c.is_whitespace())
            .collect::<String>()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
    }

    fn collect_queue_tracks(
        v: &Value,
        out: &mut Vec<Value>,
        seen: &mut std::collections::HashSet<String>,
        seen_base: &mut std::collections::HashSet<String>,
        limit: usize,
    ) {
        if out.len() >= limit { return; }
        match v {
            Value::Object(map) => {
                if let Some(p) = map.get("playlistPanelVideoRenderer") {
                    if let Some(vid) = p.get("videoId").and_then(Value::as_str) {
                        if is_valid_video_id(vid) && seen.insert(vid.to_string()) {
                            let title = p.get("title").map(join_runs_text).unwrap_or_default();
                            let artist = p.get("longBylineText").map(join_runs_text)
                                .unwrap_or_default()
                                .split('•')
                                .next()
                                .unwrap_or("")
                                .trim()
                                .to_string();
                            let duration = p.get("lengthText").map(join_runs_text).unwrap_or_default();
                            let dur_sec = parse_duration_sec(&duration);
                            let artwork = p.pointer("/thumbnail/thumbnails").map(pick_best_thumbnail).unwrap_or_default();
                            let bkey = base_title_key(&title);
                            let is_too_short = dur_sec > 0 && dur_sec < 55;
                            let is_dup_base = !bkey.is_empty() && !out.is_empty() && !seen_base.insert(bkey);
                            if !title.is_empty() && !is_too_short && !is_dup_base {
                                out.push(json!({
                                    "videoId": vid,
                                    "title": title,
                                    "artist": artist,
                                    "duration": duration,
                                    "durationSec": dur_sec,
                                    "artwork": artwork
                                }));
                            }
                        }
                    }
                    return;
                }
                for val in map.values() {
                    collect_queue_tracks(val, out, seen, seen_base, limit);
                    if out.len() >= limit { return; }
                }
            }
            Value::Array(arr) => {
                for val in arr {
                    collect_queue_tracks(val, out, seen, seen_base, limit);
                    if out.len() >= limit { return; }
                }
            }
            _ => {}
        }
    }
    collect_queue_tracks(&data, &mut tracks, &mut seen, &mut seen_base_titles, 35);
    Ok(json!({ "tracks": tracks }))
}

async fn resolve_innertube_audio_direct(
    client: &reqwest::Client,
    video_id: &str,
) -> Option<(String, String, String, u64, Option<u64>, &'static str)> {
    struct ClientDef {
        url: &'static str,
        name: &'static str,
        version: &'static str,
        ua: &'static str,
        source: &'static str,
        extra_os: Option<&'static str>,
        extra_os_ver: Option<&'static str>,
        device_make: Option<&'static str>,
        device_model: Option<&'static str>,
        sdk_ver: Option<u32>,
    }

    let clients = [
        ClientDef {
            url: "https://www.youtube.com/youtubei/v1/player",
            name: "IOS",
            version: "20.10.4",
            ua: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
            source: "innertube-ios",
            extra_os: Some("iOS"),
            extra_os_ver: Some("18.3.2.22D82"),
            device_make: Some("Apple"),
            device_model: Some("iPhone16,2"),
            sdk_ver: None,
        },
        ClientDef {
            url: "https://www.youtube.com/youtubei/v1/player",
            name: "ANDROID_VR",
            version: "1.62.27",
            ua: "com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
            source: "innertube-android-vr",
            extra_os: Some("Android"),
            extra_os_ver: Some("12L"),
            device_make: Some("Oculus"),
            device_model: Some("Quest 3"),
            sdk_ver: Some(32),
        },
    ];

    for c in clients {
        let mut client_obj = serde_json::Map::new();
        client_obj.insert("clientName".into(), json!(c.name));
        client_obj.insert("clientVersion".into(), json!(c.version));
        client_obj.insert("hl".into(), json!("en"));
        client_obj.insert("gl".into(), json!("US"));
        if let Some(v) = c.extra_os {
            client_obj.insert("osName".into(), json!(v));
        }
        if let Some(v) = c.extra_os_ver {
            client_obj.insert("osVersion".into(), json!(v));
        }
        if let Some(v) = c.device_make {
            client_obj.insert("deviceMake".into(), json!(v));
        }
        if let Some(v) = c.device_model {
            client_obj.insert("deviceModel".into(), json!(v));
        }
        if let Some(v) = c.sdk_ver {
            client_obj.insert("androidSdkVersion".into(), json!(v));
        }
        let body = json!({
            "context": { "client": Value::Object(client_obj) },
            "videoId": video_id,
            "contentCheckOk": true,
            "racyCheckOk": true,
        });

        let req_started = Instant::now();
        let res = match client
            .post(c.url)
            .header(reqwest::header::USER_AGENT, c.ua)
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .timeout(Duration::from_secs(6))
            .json(&body)
            .send()
            .await
        {
            Ok(r) if r.status().is_success() => r,
            Ok(r) => {
                plog("ITUBE", &format!("{} vid={video_id} HTTP={} ms={}", c.name, r.status().as_u16(), req_started.elapsed().as_millis()));
                continue;
            }
            Err(e) => {
                plog("ITUBE", &format!("{} vid={video_id} ms={} err={e}", c.name, req_started.elapsed().as_millis()));
                continue;
            }
        };
        let Ok(root) = res.json::<Value>().await else {
            plog("ITUBE", &format!("{} vid={video_id} json_err ms={}", c.name, req_started.elapsed().as_millis()));
            continue;
        };
        let status = root
            .get("playabilityStatus")
            .and_then(|p| p.get("status"))
            .and_then(Value::as_str)
            .unwrap_or("");
        if status != "OK" {
            plog("ITUBE", &format!("{} vid={video_id} status={status} ms={}", c.name, req_started.elapsed().as_millis()));
            continue;
        }
        let Some(adaptive) = root
            .get("streamingData")
            .and_then(|s| s.get("adaptiveFormats"))
            .and_then(Value::as_array)
        else {
            continue;
        };

        let mut best_mp4: Option<(&Value, u64)> = None;
        let mut best_any: Option<(&Value, u64)> = None;
        for fmt in adaptive {
            let Some(url) = fmt.get("url").and_then(Value::as_str) else {
                continue;
            };
            if !url.starts_with("https://") {
                continue;
            }
            let mime = fmt.get("mimeType").and_then(Value::as_str).unwrap_or("");
            if !mime.starts_with("audio/") {
                continue;
            }
            let br = fmt
                .get("bitrate")
                .and_then(Value::as_u64)
                .or_else(|| fmt.get("averageBitrate").and_then(Value::as_u64))
                .unwrap_or(0);
            if best_any.is_none_or(|(_, b)| br > b) {
                best_any = Some((fmt, br));
            }
            if mime.starts_with("audio/mp4") && best_mp4.is_none_or(|(_, b)| br > b) {
                best_mp4 = Some((fmt, br));
            }
        }

        let Some((picked, _)) = best_mp4.or(best_any) else {
            continue;
        };
        let Some(raw_url) = picked.get("url").and_then(Value::as_str) else {
            continue;
        };
        let Ok(parsed) = reqwest::Url::parse(raw_url) else {
            continue;
        };
        if !is_safe_redirect_url(&parsed) {
            continue;
        }
        let raw_mime = picked
            .get("mimeType")
            .and_then(Value::as_str)
            .unwrap_or("audio/mp4");
        let clean_mime = raw_mime
            .split(';')
            .next()
            .unwrap_or("audio/mp4")
            .trim()
            .to_string();
        let dur_sec = picked
            .get("approxDurationMs")
            .and_then(|v| {
                v.as_str()
                    .and_then(|s| s.parse::<u64>().ok())
                    .or_else(|| v.as_u64())
            })
            .map(|ms| ms / 1000)
            .unwrap_or(0);
        let content_len = picked.get("contentLength").and_then(|v| {
            v.as_str()
                .and_then(|s| s.parse::<u64>().ok())
                .or_else(|| v.as_u64())
        });

        plog(
            "ITUBE",
            &format!(
                "{} vid={video_id} OK itag={} mime={clean_mime} len={:?} host={} ms={}",
                c.name,
                picked.get("itag").and_then(Value::as_u64).unwrap_or(0),
                content_len,
                parsed.host_str().unwrap_or(""),
                req_started.elapsed().as_millis()
            ),
        );
        return Some((
            raw_url.to_string(),
            c.ua.to_string(),
            clean_mime,
            dur_sec,
            content_len,
            c.source,
        ));
    }
    None
}

#[tauri::command]
pub async fn ytmr_resolve_stream(
    app: AppHandle,
    cfg: State<'_, ConfigState>,
    video_id: String,
    source_url: Option<String>,
) -> Result<Value, String> {
    let resolve_started = Instant::now();
    let api_client = build_async_client(&cfg)?;
    let stream_client = build_stream_client(&cfg)?;
    let port = ensure_stream_proxy().await?;
    let proxy_cfg_key = cfg
        .get_path("system.proxy")
        .as_str()
        .unwrap_or("system")
        .trim()
        .to_string();
    plog("RESOLVE", &format!("START vid={video_id} has_src={} proxy={proxy_cfg_key}", source_url.as_deref().is_some_and(|s| !s.is_empty())));

    let (raw_url, ua, mime, duration_sec, content_length, source, local_path, live_ytdlp) = if let Some(src) =
        source_url.as_deref().map(str::trim).filter(|s| !s.is_empty())
    {
        let Ok(u) = tauri::Url::parse(src) else {
            return Err("invalid_source_url".to_string());
        };
        if u.scheme() != "https"
            || !u.username().is_empty()
            || u.password().is_some()
            || !u
                .host_str()
                .is_some_and(|h| h.eq_ignore_ascii_case("raw.githubusercontent.com"))
        {
            return Err("invalid_source_url".to_string());
        }
        (
            src.to_string(),
            "BetaMusicDesktop/2.0".to_string(),
            "audio/mpeg".to_string(),
            0u64,
            None,
            "uncut",
            None,
            None,
        )
    } else {
        if !is_valid_video_id(&video_id) {
            return Err("invalid_video_id".to_string());
        }
        let cache_dir = audio_cache_dir(&app)?;
        let cached_webm = cache_dir.join(format!("{video_id}.webm"));
        let cached_m4a = cache_dir.join(format!("{video_id}.m4a"));
        if cached_webm.metadata().map(|m| m.len() > 10_000).unwrap_or(false) {
            (
                String::new(),
                String::new(),
                "audio/webm".to_string(),
                0u64,
                None,
                "ytdlp-cache",
                Some(cached_webm),
                None,
            )
        } else if cached_m4a.metadata().map(|m| m.len() > 10_000).unwrap_or(false) {
            (
                String::new(),
                String::new(),
                "audio/mp4".to_string(),
                0u64,
                None,
                "ytdlp-cache",
                Some(cached_m4a),
                None,
            )
        } else if let Some(hit) = get_cached_resolved(&video_id, &proxy_cfg_key) {
            (
                hit.raw_url,
                hit.ua,
                hit.mime,
                hit.duration_sec,
                hit.content_length,
                hit.source,
                None,
                None,
            )
        } else if let Some((raw_url, ua, mime, dur, cl, src)) =
            resolve_innertube_audio_direct(&api_client, &video_id).await
        {
            put_cached_resolved(
                video_id.clone(),
                CachedResolvedStream {
                    raw_url: raw_url.clone(),
                    ua: ua.clone(),
                    mime: mime.clone(),
                    duration_sec: dur,
                    content_length: cl,
                    source: src,
                    proxy_cfg: proxy_cfg_key.clone(),
                    cached_at: Instant::now(),
                },
            );
            (raw_url, ua, mime, dur, cl, src, None, None)
        } else if let Some(bin) = crate::ytdlp::find_ytdlp_with_app(Some(&app)) {
            let proxy_arg = crate::ytdlp::validated_proxy(cfg.get_path("system.proxy").as_str().unwrap_or("system"));
            (
                String::new(),
                String::new(),
                "audio/webm".to_string(),
                0u64,
                None,
                "ytdlp-live",
                None,
                Some(LiveYtDlp {
                    bin,
                    video_id: video_id.clone(),
                    proxy_arg,
                    cache_path: cached_webm,
                }),
            )
        } else {
            return Err("ytdlp_unavailable".to_string());
        }
    };

    // Pause any other in-flight background downloads so the active track gets full proxy bandwidth,
    // warm only the initial 256KB window from IOS, AND start background yt-dlp URL upgrade so
    // bytes >= 1 MB stream seamlessly with HTTP 206 instead of hitting YouTube's 1 MB 403 wall.
    let ytdlp_bin = crate::ytdlp::find_ytdlp_with_app(Some(&app));
    let ytdlp_proxy = crate::ytdlp::validated_proxy(cfg.get_path("system.proxy").as_str().unwrap_or("system"));
    let is_mobile_capped = matches!(source, "innertube-ios" | "innertube-android-vr");
    let track_buffer = if local_path.is_none() && live_ytdlp.is_none() && is_valid_video_id(&video_id) {
        pause_other_track_buffers(&video_id);
        content_length.and_then(|cl| {
            let buf = get_or_create_track_buffer(
                &video_id,
                &raw_url,
                &ua,
                cl,
                &proxy_cfg_key,
                is_mobile_capped,
                ytdlp_bin.clone(),
                ytdlp_proxy.clone(),
            )?;
            if is_mobile_capped && cl > IOS_SAFE_BYTE_LIMIT && ytdlp_bin.is_some() {
                spawn_ytdlp_url_upgrade(buf.clone());
            }
            ensure_buffer_pump(buf.clone(), stream_client.clone(), PREFETCH_BUFFER_BYTES);
            Some(buf)
        })
    } else {
        None
    };

    let token = crate::local_api::generate_token()?;
    if let Some(m) = PROXY_TARGETS.get() {
        if let Ok(mut guard) = m.lock() {
            guard.insert(
                token.clone(),
                ProxyTarget {
                    video_id: if is_valid_video_id(&video_id) { Some(video_id.clone()) } else { None },
                    url: raw_url,
                    user_agent: ua,
                    mime_type: mime.clone(),
                    content_length,
                    client: if local_path.is_some() || live_ytdlp.is_some() { None } else { Some(stream_client) },
                    local_path,
                    live_ytdlp,
                    track_buffer,
                },
            );
        }
    }

    let proxy_url = format!("http://127.0.0.1:{port}/stream?tok={token}");
    plog("RESOLVE", &format!("DONE vid={video_id} source={source} mime={mime} len={content_length:?} dur={duration_sec} ms={}", resolve_started.elapsed().as_millis()));

    Ok(json!({
        "url": proxy_url,
        "mimeType": mime,
        "durationSec": duration_sec,
        "source": source
    }))
}

#[tauri::command]
pub async fn ytmr_prefetch_stream(
    app: AppHandle,
    cfg: State<'_, ConfigState>,
    video_id: String,
) -> Result<Value, String> {
    if !is_valid_video_id(&video_id) {
        return Ok(json!({ "ok": false }));
    }
    let proxy_cfg_key = cfg
        .get_path("system.proxy")
        .as_str()
        .unwrap_or("system")
        .trim()
        .to_string();

    if let Ok(cache_dir) = audio_cache_dir(&app) {
        if cache_dir
            .join(format!("{video_id}.webm"))
            .metadata()
            .map(|m| m.len() > 10_000)
            .unwrap_or(false)
            || cache_dir
                .join(format!("{video_id}.m4a"))
                .metadata()
                .map(|m| m.len() > 10_000)
                .unwrap_or(false)
        {
            return Ok(json!({ "ok": true, "cached": true }));
        }
    }

    // If URL is already cached, make sure first 256KB of audio is pre-buffered in RAM too
    if let Some(hit) = get_cached_resolved(&video_id, &proxy_cfg_key) {
        if let Some(cl) = hit.content_length {
            if let Ok(stream_client) = build_stream_client(&cfg) {
                let is_mobile = matches!(hit.source, "innertube-ios" | "innertube-android-vr");
                let ytdlp_bin = crate::ytdlp::find_ytdlp_with_app(Some(&app));
                let ytdlp_proxy = crate::ytdlp::validated_proxy(cfg.get_path("system.proxy").as_str().unwrap_or("system"));
                if let Some(buf) = get_or_create_track_buffer(&video_id, &hit.raw_url, &hit.ua, cl, &proxy_cfg_key, is_mobile, ytdlp_bin, ytdlp_proxy) {
                    ensure_buffer_pump(buf, stream_client, PREFETCH_BUFFER_BYTES);
                }
            }
        }
        return Ok(json!({ "ok": true, "cached": true }));
    }

    // Deduplicate concurrent prefetches and bound concurrency so fast hovers don't flood
    let sem = PREFETCH_SEM
        .get_or_init(|| Arc::new(Semaphore::new(MAX_CONCURRENT_PREFETCH)))
        .clone();
    let Ok(_permit) = sem.try_acquire_owned() else {
        return Ok(json!({ "ok": false, "busy": true }));
    };
    let inflight = PREFETCH_INFLIGHT.get_or_init(|| Mutex::new(std::collections::HashSet::new()));
    {
        let Ok(mut g) = inflight.lock() else {
            return Ok(json!({ "ok": false }));
        };
        if !g.insert(video_id.clone()) {
            return Ok(json!({ "ok": true, "inflight": true }));
        }
    }
    struct InflightGuard(String);
    impl Drop for InflightGuard {
        fn drop(&mut self) {
            if let Some(cell) = PREFETCH_INFLIGHT.get() {
                if let Ok(mut g) = cell.lock() {
                    g.remove(&self.0);
                }
            }
        }
    }
    let _guard = InflightGuard(video_id.clone());

    let api_client = build_async_client(&cfg)?;
    let stream_client = build_stream_client(&cfg)?;
    if let Some((raw_url, ua, mime, dur, cl, src)) =
        resolve_innertube_audio_direct(&api_client, &video_id).await
    {
        put_cached_resolved(
            video_id.clone(),
            CachedResolvedStream {
                raw_url: raw_url.clone(),
                ua: ua.clone(),
                mime,
                duration_sec: dur,
                content_length: cl,
                source: src,
                proxy_cfg: proxy_cfg_key.clone(),
                cached_at: Instant::now(),
            },
        );
        if let Some(total) = cl {
            let is_mobile = matches!(src, "innertube-ios" | "innertube-android-vr");
            let ytdlp_bin = crate::ytdlp::find_ytdlp_with_app(Some(&app));
            let ytdlp_proxy = crate::ytdlp::validated_proxy(cfg.get_path("system.proxy").as_str().unwrap_or("system"));
            if let Some(buf) = get_or_create_track_buffer(&video_id, &raw_url, &ua, total, &proxy_cfg_key, is_mobile, ytdlp_bin, ytdlp_proxy) {
                ensure_buffer_pump(buf, stream_client, PREFETCH_BUFFER_BYTES);
            }
        }
        return Ok(json!({ "ok": true, "cached": false, "source": src }));
    }
    Ok(json!({ "ok": false }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_byte_range_cases() {
        assert_eq!(parse_byte_range(None, 100), Some((0, 99)));
        assert_eq!(parse_byte_range(Some("bytes=10-19"), 100), Some((10, 19)));
        assert_eq!(parse_byte_range(Some("bytes=50-"), 100), Some((50, 99)));
        assert_eq!(parse_byte_range(Some("bytes=-10"), 100), Some((90, 99)));
        assert_eq!(parse_byte_range(Some("bytes=100-120"), 100), None);
        assert_eq!(parse_byte_range(Some("bytes=20-10"), 100), None);
    }

    #[test]
    fn fifo_eviction_preserves_newest_entries() {
        let mut store = ProxyTargetStore::default();
        for i in 0..(MAX_PROXY_TARGETS + 2) {
            store.insert(format!("tok-{i}"), ProxyTarget::default());
        }
        assert!(store.get("tok-0").is_none());
        assert!(store.get("tok-1").is_none());
        assert!(store.get(&format!("tok-{}", MAX_PROXY_TARGETS + 1)).is_some());
    }

    #[test]
    fn redirect_validator_blocks_private_and_http() {
        assert!(is_safe_redirect_url(&reqwest::Url::parse("https://rr1.googlevideo.com/a").unwrap()));
        assert!(!is_safe_redirect_url(&reqwest::Url::parse("http://rr1.googlevideo.com/a").unwrap()));
        assert!(!is_safe_redirect_url(&reqwest::Url::parse("https://127.0.0.1/a").unwrap()));
        assert!(!is_safe_redirect_url(&reqwest::Url::parse("https://192.168.1.1/a").unwrap()));
        assert!(!is_safe_redirect_url(&reqwest::Url::parse("https://user:pass@example.com/a").unwrap()));
    }
}
