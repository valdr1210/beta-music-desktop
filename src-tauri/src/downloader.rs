use crate::config::ConfigState;
use serde_json::{json, Value};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;
use tokio::io::AsyncWriteExt;

const MAX_AUDIO_BYTES: u64 = 100 * 1024 * 1024;
const MAX_ARTWORK_BYTES: usize = 5 * 1024 * 1024;
const MAX_ID3_TEXT_CHARS: usize = 512;
const ALLOWED_REPLACEMENT_HOSTS: &[&str] = &["raw.githubusercontent.com"];

static DL_CLIENT_CACHE: OnceLock<Mutex<Option<(String, reqwest::Client)>>> = OnceLock::new();
const ALLOWED_ARTWORK_HOSTS: &[&str] = &[
    "lh3.googleusercontent.com",
    "i.ytimg.com",
    "i9.ytimg.com",
    "yt3.ggpht.com",
    "yt3.googleusercontent.com",
    "cdn-images.dzcdn.net",
];
const DOWNLOAD_SUBDIR: &str = "Beta Music";

const ANDROID_VR_UA: &str = "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip";
const IOS_UA: &str = "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)";

struct ResolvedAudio {
    url: String,
    user_agent: &'static str,
    ext: &'static str,
    source: &'static str,
    content_length: Option<u64>,
}

fn build_client(cfg: &ConfigState) -> Result<reqwest::Client, String> {
    let proxy_cfg = cfg
        .get_path("system.proxy")
        .as_str()
        .unwrap_or("system")
        .trim()
        .to_string();

    let cell = DL_CLIENT_CACHE.get_or_init(|| Mutex::new(None));
    if let Ok(guard) = cell.lock() {
        if let Some((cached_proxy, client)) = guard.as_ref() {
            if *cached_proxy == proxy_cfg {
                return Ok(client.clone());
            }
        }
    }

    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(300))
        .redirect(crate::innertube::safe_redirect_policy());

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

    let client = builder.build().map_err(|e| format!("http_client_error: {e}"))?;
    if let Ok(mut guard) = cell.lock() {
        *guard = Some((proxy_cfg, client.clone()));
    }
    Ok(client)
}

fn cleanup_stale_part_files(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let cutoff = Duration::from_secs(3600);
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with(".ytmr-") && name.ends_with(".part") {
            let stale = entry
                .metadata()
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.elapsed().ok())
                .is_some_and(|age| age > cutoff);
            if stale {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
}

fn is_valid_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn is_allowed_replacement_url(raw: &str) -> bool {
    let Ok(u) = tauri::Url::parse(raw.trim()) else {
        return false;
    };
    if u.scheme() != "https" {
        return false;
    }
    if !u.username().is_empty() || u.password().is_some() {
        return false;
    }
    let Some(host) = u.host_str() else {
        return false;
    };
    let host_lc = host.to_ascii_lowercase();
    ALLOWED_REPLACEMENT_HOSTS.iter().any(|h| *h == host_lc)
}

fn sanitize_filename(raw: &str) -> String {
    let mut cleaned = String::with_capacity(raw.len());
    for ch in raw.chars() {
        if ch.is_control() || matches!(ch, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') {
            cleaned.push('_');
        } else {
            cleaned.push(ch);
        }
    }
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim_matches(|c| c == '.' || c == ' ').to_string();
    let truncated: String = trimmed.chars().take(120).collect();
    let base = truncated.trim_end_matches(['.', ' ']);
    if base.is_empty() {
        return "track".to_string();
    }
    let upper = base.to_ascii_uppercase();
    let first_seg = upper.split('.').next().unwrap_or("");
    let reserved = matches!(
        first_seg,
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    );
    if reserved {
        format!("_{base}")
    } else {
        base.to_string()
    }
}

fn build_base_name(artist: &str, title: &str, video_id: &str) -> String {
    let a = artist.trim();
    let t = title.trim();
    let raw = match (a.is_empty(), t.is_empty()) {
        (false, false) => format!("{a} - {t}"),
        (true, false) => t.to_string(),
        (false, true) => a.to_string(),
        (true, true) => {
            if !video_id.is_empty() {
                video_id.to_string()
            } else {
                "track".to_string()
            }
        }
    };
    sanitize_filename(&raw)
}

fn downloads_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .download_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| format!("downloads_dir_error: {e}"))?;
    let target = base.join(DOWNLOAD_SUBDIR);
    fs::create_dir_all(&target).map_err(|e| format!("mkdir_error: {e}"))?;
    Ok(target)
}

fn unique_file_path(dir: &Path, base_name: &str, ext: &str) -> PathBuf {
    let candidate = dir.join(format!("{base_name}.{ext}"));
    if !candidate.exists() {
        return candidate;
    }
    for n in 2..=999 {
        let next = dir.join(format!("{base_name} ({n}).{ext}"));
        if !next.exists() {
            return next;
        }
    }
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    dir.join(format!("{base_name}_{stamp}.{ext}"))
}

fn ext_from_content_type(ct: &str) -> Option<&'static str> {
    let mime = ct.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    match mime.as_str() {
        "audio/mpeg" | "audio/mp3" => Some("mp3"),
        "audio/mp4" | "audio/x-m4a" | "audio/aac" => Some("m4a"),
        "audio/webm" => Some("webm"),
        "audio/ogg" | "audio/opus" => Some("ogg"),
        "audio/flac" | "audio/x-flac" => Some("flac"),
        "audio/wav" | "audio/x-wav" => Some("wav"),
        _ => None,
    }
}

fn ext_from_magic(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 4 && &bytes[..4] == b"fLaC" {
        return Some("flac");
    }
    if bytes.len() >= 4 && &bytes[..4] == b"OggS" {
        return Some("ogg");
    }
    if bytes.len() >= 8 && &bytes[4..8] == b"ftyp" {
        return Some("m4a");
    }
    if bytes.len() >= 4 && bytes[..4] == [0x1A, 0x45, 0xDF, 0xA3] {
        return Some("webm");
    }
    if bytes.len() >= 3 && &bytes[..3] == b"ID3" {
        return Some("mp3");
    }
    if bytes.len() >= 2 && bytes[0] == 0xFF && matches!(bytes[1] & 0xFE, 0xFA | 0xF2 | 0xE2) {
        return Some("mp3");
    }
    None
}

async fn resolve_innertube_client(
    client: &reqwest::Client,
    video_id: &str,
    preferred_format: &str,
    payload: Value,
    user_agent: &'static str,
) -> Result<ResolvedAudio, String> {
    let res = client
        .post("https://www.youtube.com/youtubei/v1/player")
        .header(reqwest::header::USER_AGENT, user_agent)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("innertube_request_failed: {e}"))?;

    if !res.status().is_success() {
        return Err(format!("innertube_http_{}", res.status().as_u16()));
    }

    let data: Value = res
        .json()
        .await
        .map_err(|e| format!("innertube_json_failed: {e}"))?;

    let status = data
        .pointer("/playabilityStatus/status")
        .and_then(Value::as_str)
        .unwrap_or("UNKNOWN");
    if status != "OK" {
        let reason = data
            .pointer("/playabilityStatus/reason")
            .and_then(Value::as_str)
            .unwrap_or(status);
        return Err(format!("unplayable: {reason}"));
    }

    let formats = data
        .pointer("/streamingData/adaptiveFormats")
        .and_then(Value::as_array)
        .ok_or_else(|| "no_adaptive_formats".to_string())?;

    let want_webm = preferred_format.eq_ignore_ascii_case("webm")
        || preferred_format.eq_ignore_ascii_case("opus");

    let mut best: Option<(i32, u64, String, &'static str, Option<u64>)> = None;

    for f in formats {
        let mime = f.get("mimeType").and_then(Value::as_str).unwrap_or("");
        if !mime.starts_with("audio/") {
            continue;
        }
        let Some(url) = f.get("url").and_then(Value::as_str) else {
            continue;
        };
        if url.is_empty() || f.get("signatureCipher").is_some() {
            continue;
        }
        let itag = f.get("itag").and_then(Value::as_i64).unwrap_or(0);
        let bitrate = f.get("bitrate").and_then(Value::as_u64).unwrap_or(0);
        let is_mp4 = mime.starts_with("audio/mp4");
        let is_webm = mime.starts_with("audio/webm");
        let ext = if is_webm { "webm" } else { "m4a" };

        let score = if want_webm {
            if itag == 251 {
                100
            } else if is_webm {
                80
            } else if itag == 140 {
                60
            } else {
                40
            }
        } else if itag == 140 {
            100
        } else if is_mp4 {
            80
        } else if itag == 251 {
            60
        } else {
            40
        };

        let cl = f
            .get("contentLength")
            .and_then(Value::as_str)
            .and_then(|s| s.parse::<u64>().ok());

        let replace = match &best {
            None => true,
            Some((b_score, b_br, _, _, _)) => score > *b_score || (score == *b_score && bitrate > *b_br),
        };
        if replace {
            best = Some((score, bitrate, url.to_string(), ext, cl));
        }
    }

    let (_, _, url, ext, cl) = best.ok_or_else(|| format!("no_direct_audio_for_{video_id}"))?;

    Ok(ResolvedAudio {
        url,
        user_agent,
        ext,
        source: "original",
        content_length: cl,
    })
}

async fn resolve_original_audio(
    client: &reqwest::Client,
    video_id: &str,
    preferred_format: &str,
) -> Result<ResolvedAudio, String> {
    let ios_payload = json!({
        "context": {
            "client": {
                "clientName": "IOS",
                "clientVersion": "20.10.4",
                "deviceMake": "Apple",
                "deviceModel": "iPhone16,2",
                "osName": "iPhone",
                "osVersion": "18.3.2.22D82",
                "hl": "en",
                "gl": "US"
            }
        },
        "videoId": video_id,
        "contentCheckOk": true,
        "racyCheckOk": true
    });

    let first_err = match resolve_innertube_client(
        client,
        video_id,
        preferred_format,
        ios_payload,
        IOS_UA,
    )
    .await
    {
        Ok(audio) => return Ok(audio),
        Err(e) => e,
    };

    let vr_payload = json!({
        "context": {
            "client": {
                "clientName": "ANDROID_VR",
                "clientVersion": "1.60.19",
                "deviceMake": "Oculus",
                "deviceModel": "Quest 3",
                "osName": "Android",
                "osVersion": "12L",
                "androidSdkVersion": 32,
                "hl": "en",
                "gl": "US"
            }
        },
        "videoId": video_id,
        "contentCheckOk": true,
        "racyCheckOk": true
    });

    resolve_innertube_client(client, video_id, preferred_format, vr_payload, ANDROID_VR_UA)
        .await
        .map_err(|e2| format!("{first_err}; android_vr_fallback: {e2}"))
}

fn emit_progress(app: &AppHandle, payload: Value) {
    let _ = app.emit_to("main", "ytmr:download-progress", payload);
}

fn is_allowed_artwork_url(raw: &str) -> bool {
    let Ok(u) = tauri::Url::parse(raw.trim()) else {
        return false;
    };
    if u.scheme() != "https" || !u.username().is_empty() || u.password().is_some() {
        return false;
    }
    let Some(host) = u.host_str() else {
        return false;
    };
    let host_lc = host.to_ascii_lowercase();
    ALLOWED_ARTWORK_HOSTS.iter().any(|h| *h == host_lc)
}

fn upgrade_artwork_url(raw: &str) -> String {
    let s = raw.trim();
    if s.contains("googleusercontent.com/") {
        if let Some(idx) = s.rfind("=w") {
            let prefix = &s[..idx];
            return format!("{prefix}=w544-h544-l90-rj");
        }
        if let Some(idx) = s.rfind("=s") {
            let prefix = &s[..idx];
            return format!("{prefix}=s544");
        }
    }
    s.to_string()
}

fn detect_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 8 && bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some("image/png")
    } else if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        Some("image/jpeg")
    } else {
        None
    }
}

async fn fetch_cover_art(
    client: &reqwest::Client,
    artwork_url: Option<&str>,
) -> Option<(Vec<u8>, &'static str)> {
    let raw = artwork_url?.trim();
    if raw.is_empty() {
        return None;
    }
    let upgraded = upgrade_artwork_url(raw);
    let candidate = if is_allowed_artwork_url(&upgraded) {
        upgraded
    } else if is_allowed_artwork_url(raw) {
        raw.to_string()
    } else {
        return None;
    };

    let mut res = client
        .get(&candidate)
        .header(reqwest::header::USER_AGENT, "BetaMusicDesktop/2.0")
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = res.chunk().await.ok()? {
        if bytes.len() + chunk.len() > MAX_ARTWORK_BYTES {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    let mime = detect_image_mime(&bytes)?;
    Some((bytes, mime))
}

fn strip_id3_tags(mut data: &[u8]) -> &[u8] {
    while data.len() >= 10 && &data[0..3] == b"ID3" {
        let flags = data[5];
        let size = ((data[6] as usize & 0x7f) << 21)
            | ((data[7] as usize & 0x7f) << 14)
            | ((data[8] as usize & 0x7f) << 7)
            | (data[9] as usize & 0x7f);
        let footer = if (flags & 0x10) != 0 { 10 } else { 0 };
        let total = 10usize.saturating_add(size).saturating_add(footer);
        if total >= data.len() {
            return &[];
        }
        data = &data[total..];
    }
    if data.len() >= 128 && &data[data.len() - 128..data.len() - 125] == b"TAG" {
        data = &data[..data.len() - 128];
    }
    data
}

fn encode_syncsafe(val: usize) -> [u8; 4] {
    [
        ((val >> 21) & 0x7f) as u8,
        ((val >> 14) & 0x7f) as u8,
        ((val >> 7) & 0x7f) as u8,
        (val & 0x7f) as u8,
    ]
}

fn push_text_frame(out: &mut Vec<u8>, id: &[u8; 4], text: &str) {
    let trimmed: String = text.trim().chars().take(MAX_ID3_TEXT_CHARS).collect();
    if trimmed.is_empty() {
        return;
    }
    let mut payload = Vec::with_capacity(3 + trimmed.len() * 2);
    payload.push(0x01); // UTF-16 with BOM
    payload.push(0xFF);
    payload.push(0xFE);
    for unit in trimmed.encode_utf16() {
        payload.extend_from_slice(&unit.to_le_bytes());
    }
    out.extend_from_slice(id);
    out.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    out.extend_from_slice(&[0x00, 0x00]); // flags
    out.extend_from_slice(&payload);
}

fn build_id3v23_tag(
    title: &str,
    artist: &str,
    album: &str,
    cover: Option<&(Vec<u8>, &'static str)>,
) -> Vec<u8> {
    let mut frames = Vec::new();
    push_text_frame(&mut frames, b"TIT2", title);
    push_text_frame(&mut frames, b"TPE1", artist);
    push_text_frame(&mut frames, b"TALB", album);
    if let Some((img_bytes, mime)) = cover {
        let mut payload = Vec::with_capacity(mime.len() + 3 + img_bytes.len());
        payload.push(0x00); // ISO-8859-1 encoding for mime & empty description
        payload.extend_from_slice(mime.as_bytes());
        payload.push(0x00); // MIME terminator
        payload.push(0x03); // Picture type: Front cover
        payload.push(0x00); // Empty description terminator
        payload.extend_from_slice(img_bytes);

        frames.extend_from_slice(b"APIC");
        frames.extend_from_slice(&(payload.len() as u32).to_be_bytes());
        frames.extend_from_slice(&[0x00, 0x00]);
        frames.extend_from_slice(&payload);
    }

    let mut tag = Vec::with_capacity(10 + frames.len());
    tag.extend_from_slice(b"ID3");
    tag.push(0x03); // ID3v2.3
    tag.push(0x00); // revision
    tag.push(0x00); // flags
    tag.extend_from_slice(&encode_syncsafe(frames.len()));
    tag.extend_from_slice(&frames);
    tag
}

fn rewrite_mp3_tags(
    path: &Path,
    title: &str,
    artist: &str,
    album: &str,
    cover: Option<&(Vec<u8>, &'static str)>,
) -> Result<u64, String> {
    let raw = fs::read(path).map_err(|e| format!("tag_read_error: {e}"))?;
    let audio_only = strip_id3_tags(&raw);
    let id3 = build_id3v23_tag(title, artist, album, cover);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp = path.with_extension(format!("tag.{}.{stamp}.tmp", std::process::id()));
    let write_res: Result<(), String> = (|| {
        let mut f = File::create(&tmp).map_err(|e| format!("tag_write_error: {e}"))?;
        f.write_all(&id3).map_err(|e| format!("tag_write_error: {e}"))?;
        f.write_all(audio_only)
            .map_err(|e| format!("tag_write_error: {e}"))?;
        f.flush().map_err(|e| format!("tag_flush_error: {e}"))?;
        Ok(())
    })();
    if let Err(e) = write_res {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    if let Err(e) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("tag_rename_error: {e}"));
    }
    Ok((id3.len() + audio_only.len()) as u64)
}

#[cfg(windows)]
const FFMPEG_BIN: &str = "ffmpeg.exe";
#[cfg(not(windows))]
const FFMPEG_BIN: &str = "ffmpeg";

#[cfg(windows)]
const FFMPEG_URL: &str =
    "https://github.com/BtbN/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-lgpl.zip";
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const FFMPEG_URL: &str =
    "https://github.com/BtbN/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linux64-lgpl.tar.xz";
#[cfg(all(target_os = "linux", target_arch = "aarch64"))]
const FFMPEG_URL: &str =
    "https://github.com/BtbN/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-linuxarm64-lgpl.tar.xz";

static FFMPEG_ENSURE_STARTED: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

fn ffmpeg_app_bin_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_local_data_dir()
        .ok()
        .map(|d| d.join("bin").join(FFMPEG_BIN))
}

fn find_ffmpeg(app: Option<&AppHandle>) -> Option<PathBuf> {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let cand = dir.join(FFMPEG_BIN);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    if let Some(a) = app {
        if let Some(cand) = ffmpeg_app_bin_path(a) {
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let cand = dir.join(FFMPEG_BIN);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    None
}

#[cfg(any(windows, all(target_os = "linux", any(target_arch = "x86_64", target_arch = "aarch64"))))]
pub fn ensure_ffmpeg_in_background(app: AppHandle) {
    if FFMPEG_ENSURE_STARTED.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return;
    }
    if find_ffmpeg(Some(&app)).is_some() {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let Some(target_bin) = ffmpeg_app_bin_path(&app) else {
            return;
        };
        let Some(bin_dir) = target_bin.parent().map(Path::to_path_buf) else {
            return;
        };
        if let Err(e) = fs::create_dir_all(&bin_dir) {
            crate::innertube::plog("FFMPEG", &format!("mkdir failed: {e}"));
            return;
        }
        let ext = if cfg!(windows) { "zip" } else { "tar.xz" };
        let archive_path = bin_dir.join(format!(".ffmpeg-dl.{ext}"));
        let extract_dir = bin_dir.join(".ffmpeg-extract");
        let _ = fs::remove_file(&archive_path);
        let _ = fs::remove_dir_all(&extract_dir);

        crate::innertube::plog("FFMPEG", "Downloading ffmpeg on first launch...");
        let client = {
            let cfg_state = app.state::<ConfigState>();
            match build_client(&cfg_state) {
                Ok(c) => c,
                Err(e) => {
                    crate::innertube::plog("FFMPEG", &format!("client error: {e}"));
                    return;
                }
            }
        };

        let mut res = match client
            .get(FFMPEG_URL)
            .header(reqwest::header::USER_AGENT, "BetaMusicDesktop/2.0")
            .send()
            .await
        {
            Ok(r) if r.status().is_success() => r,
            Ok(r) => {
                crate::innertube::plog("FFMPEG", &format!("HTTP {}", r.status()));
                return;
            }
            Err(e) => {
                crate::innertube::plog("FFMPEG", &format!("download failed: {e}"));
                return;
            }
        };

        let dl_ok: Result<(), String> = async {
            let mut out = tokio::fs::File::create(&archive_path)
                .await
                .map_err(|e| format!("create archive: {e}"))?;
            let mut total: u64 = 0;
            while let Some(chunk) = res.chunk().await.map_err(|e| format!("chunk: {e}"))? {
                total = total.saturating_add(chunk.len() as u64);
                if total > 350 * 1024 * 1024 {
                    return Err("archive_too_large".to_string());
                }
                out.write_all(&chunk)
                    .await
                    .map_err(|e| format!("write: {e}"))?;
            }
            out.flush().await.map_err(|e| format!("flush: {e}"))?;
            Ok(())
        }
        .await;

        if let Err(e) = dl_ok {
            let _ = fs::remove_file(&archive_path);
            crate::innertube::plog("FFMPEG", &format!("download error: {e}"));
            return;
        }

        let arch_clone = archive_path.clone();
        let ext_dir_clone = extract_dir.clone();
        let target_clone = target_bin.clone();
        let extract_res = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
            fs::create_dir_all(&ext_dir_clone).map_err(|e| format!("mkdir extract: {e}"))?;
            let mut cmd = std::process::Command::new("tar");
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x0800_0000);
                cmd.args(["-xf"])
                    .arg(&arch_clone)
                    .args(["-C"])
                    .arg(&ext_dir_clone);
            }
            #[cfg(not(windows))]
            {
                cmd.args(["-xf"])
                    .arg(&arch_clone)
                    .args(["-C"])
                    .arg(&ext_dir_clone);
            }
            let status = cmd
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status()
                .map_err(|e| format!("tar spawn: {e}"))?;
            if !status.success() {
                return Err(format!("tar exit: {status}"));
            }

            // Locate extracted bin/ffmpeg(.exe)
            let mut found: Option<PathBuf> = None;
            if let Ok(entries) = fs::read_dir(&ext_dir_clone) {
                for entry in entries.flatten() {
                    let cand = entry.path().join("bin").join(FFMPEG_BIN);
                    if cand.is_file() {
                        found = Some(cand);
                        break;
                    }
                }
            }
            let src = found.ok_or_else(|| "ffmpeg_bin_not_found_in_archive".to_string())?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if let Ok(meta) = fs::metadata(&src) {
                    let mut perm = meta.permissions();
                    perm.set_mode(0o755);
                    let _ = fs::set_permissions(&src, perm);
                }
            }
            if target_clone.exists() {
                let _ = fs::remove_file(&target_clone);
            }
            fs::rename(&src, &target_clone).or_else(|_| {
                fs::copy(&src, &target_clone)
                    .map(|_| ())
                    .map_err(|e| format!("install ffmpeg: {e}"))
            })?;
            Ok(())
        })
        .await;

        let _ = fs::remove_file(&archive_path);
        let _ = fs::remove_dir_all(&extract_dir);

        match extract_res {
            Ok(Ok(())) => {
                crate::innertube::plog("FFMPEG", &format!("Installed at {}", target_bin.display()));
            }
            Ok(Err(e)) => {
                crate::innertube::plog("FFMPEG", &format!("extract error: {e}"));
            }
            Err(e) => {
                crate::innertube::plog("FFMPEG", &format!("join error: {e}"));
            }
        }
    });
}

#[cfg(not(any(windows, all(target_os = "linux", any(target_arch = "x86_64", target_arch = "aarch64")))))]
pub fn ensure_ffmpeg_in_background(_app: AppHandle) {}

async fn embed_m4a_tags_with_ffmpeg(
    app: &AppHandle,
    path: &Path,
    title: &str,
    artist: &str,
    album: &str,
    cover: Option<&(Vec<u8>, &'static str)>,
) -> Result<u64, String> {
    let ff = find_ffmpeg(Some(app)).ok_or_else(|| "ffmpeg_not_found".to_string())?;
    let inp = path.to_path_buf();
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let out = path.with_file_name(format!(".ytmr-tag-{stamp}.m4a"));
    let cover_path = cover.map(|(_, mime)| {
        let ext = if *mime == "image/png" { "png" } else { "jpg" };
        path.with_file_name(format!(".ytmr-cov-{stamp}.{ext}"))
    });
    if let (Some((bytes, _)), Some(cp)) = (cover, cover_path.as_ref()) {
        fs::write(cp, bytes).map_err(|e| format!("cover_write_error: {e}"))?;
    }
    let title_s = title.trim().chars().take(MAX_ID3_TEXT_CHARS).collect::<String>();
    let artist_s = artist.trim().chars().take(MAX_ID3_TEXT_CHARS).collect::<String>();
    let album_s = album.trim().chars().take(MAX_ID3_TEXT_CHARS).collect::<String>();

    let res = tauri::async_runtime::spawn_blocking(move || -> Result<u64, String> {
        let mut cmd = std::process::Command::new(&ff);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000);
        }
        cmd.stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .args(["-y", "-loglevel", "error", "-i"])
            .arg(&inp);
        if let Some(cp) = cover_path.as_ref() {
            cmd.arg("-i").arg(cp).args([
                "-map", "0:a",
                "-map", "1:v",
                "-c", "copy",
                "-disposition:v:0", "attached_pic",
            ]);
        } else {
            cmd.args(["-c", "copy"]);
        }
        if !title_s.is_empty() {
            cmd.arg("-metadata").arg(format!("title={title_s}"));
        }
        if !artist_s.is_empty() {
            cmd.arg("-metadata").arg(format!("artist={artist_s}"));
        }
        if !album_s.is_empty() {
            cmd.arg("-metadata").arg(format!("album={album_s}"));
        }
        cmd.args(["-movflags", "+faststart", "-f", "ipod"]).arg(&out);

        let status = cmd.status().map_err(|e| format!("ffmpeg_spawn_error: {e}"))?;
        if let Some(cp) = cover_path.as_ref() {
            let _ = fs::remove_file(cp);
        }
        if !status.success() {
            let _ = fs::remove_file(&out);
            return Err("ffmpeg_tag_failed".to_string());
        }
        let meta = fs::metadata(&out).map_err(|e| format!("ffmpeg_missing_out: {e}"))?;
        let new_len = meta.len();
        fs::rename(&out, &inp).map_err(|e| {
            let _ = fs::remove_file(&out);
            format!("ffmpeg_replace_error: {e}")
        })?;
        Ok(new_len)
    })
    .await
    .map_err(|e| format!("ffmpeg_join_error: {e}"))?;
    res
}

async fn convert_to_mp3_with_ffmpeg(
    app: Option<&AppHandle>,
    input: &Path,
    output: &Path,
) -> Result<u64, String> {
    let ff = find_ffmpeg(app).ok_or_else(|| "ffmpeg_not_found".to_string())?;
    let inp = input.to_path_buf();
    let out = output.to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = std::process::Command::new(&ff);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let status = cmd
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .args(["-y", "-loglevel", "error", "-i"])
            .arg(&inp)
            .args(["-vn", "-codec:a", "libmp3lame", "-b:a", "192k", "-f", "mp3"])
            .arg(&out)
            .status()
            .map_err(|e| format!("ffmpeg_spawn_error: {e}"))?;
        if !status.success() {
            let _ = fs::remove_file(&out);
            return Err("ffmpeg_convert_failed".to_string());
        }
        let meta = fs::metadata(&out).map_err(|e| format!("ffmpeg_missing_out: {e}"))?;
        Ok(meta.len())
    })
    .await
    .map_err(|e| format!("ffmpeg_join_error: {e}"))?
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn ytmr_download_track(
    app: AppHandle,
    cfg: State<'_, ConfigState>,
    download_id: String,
    video_id: String,
    title: String,
    artist: String,
    album: Option<String>,
    artwork_url: Option<String>,
    source_url: Option<String>,
    preferred_format: Option<String>,
) -> Result<Value, String> {
    let client = build_client(&cfg)?;
    let dl_dir = downloads_dir(&app)?;
    cleanup_stale_part_files(&dl_dir);
    let fmt_pref = preferred_format.unwrap_or_else(|| "m4a".to_string());

    let trimmed_source = source_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let resolved = if let Some(src_url) = trimmed_source {
        if !is_allowed_replacement_url(src_url) {
            return Err("invalid_source_url".to_string());
        }
        ResolvedAudio {
            url: src_url.to_string(),
            user_agent: "BetaMusicDesktop/2.0",
            ext: "mp3",
            source: "uncut",
            content_length: None,
        }
    } else {
        if !is_valid_video_id(&video_id) {
            return Err("invalid_video_id".to_string());
        }
        // Prefer yt-dlp for original YouTube downloads (full-length, no 1MB 403 cutoff).
        if crate::ytdlp::find_ytdlp_with_app(Some(&app)).is_some() {
            emit_progress(
                &app,
                json!({
                    "id": download_id,
                    "status": "starting",
                    "source": "ytdlp",
                    "received": 0,
                    "total": 0,
                    "percent": 5
                }),
            );
            let stamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let tmp_path = dl_dir.join(format!(".ytmr-{}-{stamp}.m4a", std::process::id()));
            match crate::ytdlp::download_audio_file(Some(&app), &cfg, &video_id, &tmp_path).await {
                Ok(bytes) => {
                    let want_mp3 = cfg
                        .get_path("plugins.downloader.format")
                        .as_str()
                        .map(|s| s.eq_ignore_ascii_case("mp3"))
                        .unwrap_or(false);
                    let mut out_tmp = tmp_path.clone();
                    let mut out_ext = "m4a";
                    let mut out_bytes = bytes;
                    if want_mp3 && find_ffmpeg(Some(&app)).is_some() {
                        let mp3_tmp = dl_dir.join(format!(".ytmr-{}-{stamp}.mp3", std::process::id()));
                        if let Ok(mp3_len) = convert_to_mp3_with_ffmpeg(Some(&app), &tmp_path, &mp3_tmp).await {
                            let _ = fs::remove_file(&tmp_path);
                            let cover = fetch_cover_art(&client, artwork_url.as_deref()).await;
                            let album_str = album.as_deref().unwrap_or("");
                            out_bytes = rewrite_mp3_tags(&mp3_tmp, &title, &artist, album_str, cover.as_ref())
                                .unwrap_or(mp3_len);
                            out_tmp = mp3_tmp;
                            out_ext = "mp3";
                        }
                    } else if out_ext == "m4a" {
                        let cover = fetch_cover_art(&client, artwork_url.as_deref()).await;
                        let album_str = album.as_deref().unwrap_or("");
                        if let Ok(new_len) = embed_m4a_tags_with_ffmpeg(&app, &tmp_path, &title, &artist, album_str, cover.as_ref()).await {
                            out_bytes = new_len;
                        }
                    }
                    let base_name = build_base_name(&artist, &title, &video_id);
                    let final_path = unique_file_path(&dl_dir, &base_name, out_ext);
                    if let Err(e) = fs::rename(&out_tmp, &final_path) {
                        let _ = fs::remove_file(&out_tmp);
                        return Err(format!("file_rename_error: {e}"));
                    }
                    let file_name = final_path
                        .file_name()
                        .map(|s| s.to_string_lossy().to_string())
                        .unwrap_or_default();
                    let file_path_str = final_path.to_string_lossy().to_string();
                    emit_progress(
                        &app,
                        json!({
                            "id": download_id,
                            "status": "done",
                            "source": "ytdlp",
                            "received": out_bytes,
                            "total": out_bytes,
                            "percent": 100,
                            "fileName": file_name,
                            "filePath": file_path_str
                        }),
                    );
                    return Ok(json!({
                        "ok": true,
                        "source": "ytdlp",
                        "fileName": file_name,
                        "filePath": file_path_str,
                        "bytes": out_bytes
                    }));
                }
                Err(e) => {
                    let _ = fs::remove_file(&tmp_path);
                    eprintln!("[downloader] yt-dlp failed ({e}), falling back to InnerTube");
                }
            }
        }
        resolve_original_audio(&client, &video_id, &fmt_pref).await?
    };

    emit_progress(
        &app,
        json!({
            "id": download_id,
            "status": "starting",
            "source": resolved.source,
            "received": 0,
            "total": resolved.content_length.unwrap_or(0),
            "percent": 0
        }),
    );

    let mut req = client
        .get(&resolved.url)
        .header(reqwest::header::USER_AGENT, resolved.user_agent);
    if resolved.source == "original" {
        if let Some(cl) = resolved.content_length.filter(|n| *n > 0) {
            if cl > MAX_AUDIO_BYTES {
                let err = "file_too_large".to_string();
                emit_progress(&app, json!({
                    "id": download_id, "status": "error", "source": resolved.source, "error": err
                }));
                return Err(err);
            }
            // Download in bounded 512KB chunks (YouTube IOS CDN returns 403 on unbounded requests)
            let stamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let tmp_path = dl_dir.join(format!(".ytmr-{}-{stamp}.part", std::process::id()));
            let mut file = tokio::fs::File::create(&tmp_path)
                .await
                .map_err(|e| format!("file_create_error: {e}"))?;
            let mut received: u64 = 0;
            let mut first_bytes: Vec<u8> = Vec::with_capacity(16);
            let mut last_emit = Instant::now();
            let mut last_pct: i64 = -1;
            let chunk_size: u64 = 512 * 1024;
            let res_chunked: Result<(), String> = async {
                let mut pos: u64 = 0;
                while pos < cl {
                    let end = (pos + chunk_size - 1).min(cl - 1);
                    let mut r = client
                        .get(&resolved.url)
                        .header(reqwest::header::USER_AGENT, resolved.user_agent)
                        .header(reqwest::header::RANGE, format!("bytes={pos}-{end}"))
                        .send()
                        .await
                        .map_err(|e| format!("download_request_failed: {e}"))?;
                    if r.status() != reqwest::StatusCode::PARTIAL_CONTENT {
                        return Err(format!("download_http_{}", r.status().as_u16()));
                    }
                    let mut range_received: u64 = 0;
                    while let Some(chunk) = r.chunk().await.map_err(|e| format!("download_stream_error: {e}"))? {
                        if first_bytes.len() < 16 {
                            let take = (16 - first_bytes.len()).min(chunk.len());
                            first_bytes.extend_from_slice(&chunk[..take]);
                        }
                        let chunk_len = chunk.len() as u64;
                        range_received = range_received.saturating_add(chunk_len);
                        received = received.saturating_add(chunk_len);
                        if received > MAX_AUDIO_BYTES {
                            return Err("file_too_large".to_string());
                        }
                        file.write_all(&chunk)
                            .await
                            .map_err(|e| format!("file_write_error: {e}"))?;
                        let pct = ((received as f64 / cl as f64) * 100.0).round().clamp(0.0, 100.0) as i64;
                        if last_emit.elapsed() >= Duration::from_millis(120) || pct != last_pct {
                            last_emit = Instant::now();
                            last_pct = pct;
                            emit_progress(&app, json!({
                                "id": download_id,
                                "status": "downloading",
                                "source": resolved.source,
                                "received": received,
                                "total": cl,
                                "percent": pct
                            }));
                        }
                    }
                    if range_received == 0 {
                        return Err("empty_range_response".to_string());
                    }
                    pos = pos.saturating_add(range_received);
                }
                file.flush().await.map_err(|e| format!("file_flush_error: {e}"))?;
                Ok(())
            }.await;
            drop(file);
            if let Err(err) = res_chunked {
                let _ = fs::remove_file(&tmp_path);
                emit_progress(&app, json!({
                    "id": download_id, "status": "error", "source": resolved.source, "error": err
                }));
                return Err(err);
            }
            if received == 0 {
                let _ = fs::remove_file(&tmp_path);
                let err = "empty_download".to_string();
                emit_progress(&app, json!({
                    "id": download_id, "status": "error", "source": resolved.source, "error": err
                }));
                return Err(err);
            }
            let final_ext = ext_from_magic(&first_bytes).unwrap_or(resolved.ext);
            if final_ext == "mp3" {
                let cover = fetch_cover_art(&client, artwork_url.as_deref()).await;
                let album_str = album.as_deref().unwrap_or("");
                if let Ok(new_len) = rewrite_mp3_tags(&tmp_path, &title, &artist, album_str, cover.as_ref()) {
                    received = new_len;
                }
            }
            let base_name = build_base_name(&artist, &title, &video_id);
            let final_path = unique_file_path(&dl_dir, &base_name, final_ext);
            fs::rename(&tmp_path, &final_path).map_err(|e| {
                let _ = fs::remove_file(&tmp_path);
                format!("file_rename_error: {e}")
            })?;
            let file_name = final_path.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            let file_path_str = final_path.to_string_lossy().to_string();
            emit_progress(&app, json!({
                "id": download_id, "status": "done", "source": resolved.source,
                "received": received, "total": received, "percent": 100,
                "fileName": file_name, "filePath": file_path_str
            }));
            return Ok(json!({ "ok": true, "source": resolved.source, "fileName": file_name, "filePath": file_path_str, "bytes": received }));
        }
        let _ = req;
        req = client
            .get(&resolved.url)
            .header(reqwest::header::USER_AGENT, resolved.user_agent);
    }

    let mut res = req
        .send()
        .await
        .map_err(|e| format!("download_request_failed: {e}"))?;

    if !res.status().is_success() {
        return Err(format!("download_http_{}", res.status().as_u16()));
    }

    let ct_header = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    if resolved.source == "uncut" && !ct_header.is_empty() {
        let mime = ct_header.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
        if !mime.starts_with("audio/") && mime != "application/octet-stream" {
            return Err(format!("unexpected_content_type: {mime}"));
        }
    }

    let total = res.content_length().or(resolved.content_length).unwrap_or(0);
    if total > MAX_AUDIO_BYTES {
        return Err("file_too_large".to_string());
    }

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_path = dl_dir.join(format!(".ytmr-{}-{stamp}.part", std::process::id()));
    let mut file = tokio::fs::File::create(&tmp_path)
        .await
        .map_err(|e| format!("file_create_error: {e}"))?;

    let mut received: u64 = 0;
    let mut first_bytes: Vec<u8> = Vec::with_capacity(16);
    let mut last_emit = Instant::now();
    let mut last_pct: i64 = -1;

    let stream_res: Result<(), String> = async {
        while let Some(chunk) = res
            .chunk()
            .await
            .map_err(|e| format!("download_stream_error: {e}"))?
        {
            if first_bytes.len() < 16 {
                let take = (16 - first_bytes.len()).min(chunk.len());
                first_bytes.extend_from_slice(&chunk[..take]);
            }
            received = received.saturating_add(chunk.len() as u64);
            if received > MAX_AUDIO_BYTES {
                return Err("file_too_large".to_string());
            }
            file.write_all(&chunk)
                .await
                .map_err(|e| format!("file_write_error: {e}"))?;

            let pct = if total > 0 {
                ((received as f64 / total as f64) * 100.0).round().clamp(0.0, 100.0) as i64
            } else {
                -1
            };
            if last_emit.elapsed() >= Duration::from_millis(120) || (pct >= 0 && pct != last_pct) {
                last_emit = Instant::now();
                last_pct = pct;
                emit_progress(
                    &app,
                    json!({
                        "id": download_id,
                        "status": "downloading",
                        "source": resolved.source,
                        "received": received,
                        "total": total,
                        "percent": pct.max(0)
                    }),
                );
            }
        }
        file.flush()
            .await
            .map_err(|e| format!("file_flush_error: {e}"))?;
        Ok(())
    }
    .await;

    drop(file);

    if let Err(err) = stream_res {
        let _ = fs::remove_file(&tmp_path);
        emit_progress(
            &app,
            json!({
                "id": download_id,
                "status": "error",
                "source": resolved.source,
                "error": err
            }),
        );
        return Err(err);
    }

    if received == 0 {
        let _ = fs::remove_file(&tmp_path);
        return Err("empty_download".to_string());
    }

    let final_ext = if resolved.source == "uncut" {
        ext_from_content_type(&ct_header)
            .or_else(|| ext_from_magic(&first_bytes))
            .unwrap_or(resolved.ext)
    } else {
        resolved.ext
    };

    if final_ext == "mp3" {
        let cover = fetch_cover_art(&client, artwork_url.as_deref()).await;
        let album_str = album.as_deref().unwrap_or("");
        if let Ok(new_len) = rewrite_mp3_tags(&tmp_path, &title, &artist, album_str, cover.as_ref()) {
            received = new_len;
        }
    } else if final_ext == "m4a" {
        let cover = fetch_cover_art(&client, artwork_url.as_deref()).await;
        let album_str = album.as_deref().unwrap_or("");
        if let Ok(new_len) = embed_m4a_tags_with_ffmpeg(&app, &tmp_path, &title, &artist, album_str, cover.as_ref()).await {
            received = new_len;
        }
    }

    let base_name = build_base_name(&artist, &title, &video_id);
    let final_path = unique_file_path(&dl_dir, &base_name, final_ext);

    if let Err(e) = fs::rename(&tmp_path, &final_path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("file_rename_error: {e}"));
    }

    let file_name = final_path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let file_path_str = final_path.to_string_lossy().to_string();

    emit_progress(
        &app,
        json!({
            "id": download_id,
            "status": "done",
            "source": resolved.source,
            "received": received,
            "total": received,
            "percent": 100,
            "fileName": file_name,
            "filePath": file_path_str
        }),
    );

    Ok(json!({
        "ok": true,
        "source": resolved.source,
        "fileName": file_name,
        "filePath": file_path_str,
        "bytes": received
    }))
}

#[tauri::command]
pub fn ytmr_open_downloads_dir(app: AppHandle) -> Result<String, String> {
    let dir = downloads_dir(&app)?;
    let path_str = dir.to_string_lossy().to_string();
    app.opener()
        .open_path(&path_str, None::<&str>)
        .map_err(|e| format!("open_dir_error: {e}"))?;
    Ok(path_str)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_filename_handles_reserved_and_invalid() {
        assert_eq!(sanitize_filename("CON"), "_CON");
        assert_eq!(sanitize_filename("a/b:c*d?e"), "a_b_c_d_e");
        assert_eq!(sanitize_filename("   "), "track");
    }

    #[test]
    fn magic_bytes_detection() {
        assert_eq!(ext_from_magic(b"fLaC\x00\x00"), Some("flac"));
        assert_eq!(ext_from_magic(b"OggS\x00\x00"), Some("ogg"));
        assert_eq!(ext_from_magic(b"\x00\x00\x00\x18ftypM4A "), Some("m4a"));
        assert_eq!(ext_from_magic(b"ID3\x03\x00\x00"), Some("mp3"));
        assert_eq!(ext_from_magic(b"not audio"), None);
    }

    #[test]
    fn id3_text_frame_is_capped() {
        let long = "x".repeat(MAX_ID3_TEXT_CHARS + 200);
        let mut out = Vec::new();
        push_text_frame(&mut out, b"TIT2", &long);
        let payload_len = u32::from_be_bytes([out[4], out[5], out[6], out[7]]) as usize;
        // UTF-16LE BOM (3 bytes) + MAX_ID3_TEXT_CHARS * 2 bytes
        assert_eq!(payload_len, 3 + MAX_ID3_TEXT_CHARS * 2);
    }
}
