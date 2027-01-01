use serde_json::{json, Map, Value};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Write bytes atomically to `path` with mode `0o600` on Unix from file creation (no TOCTOU).
pub fn write_private_atomic(path: &Path, contents: &[u8]) -> Result<(), String> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp = path.with_extension(format!("tmp.{}.{stamp}", std::process::id()));

    let mut opts = OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }

    let mut file = opts
        .open(&tmp)
        .map_err(|e| format!("temp file open failed: {e}"))?;
    if let Err(e) = file.write_all(contents).and_then(|()| file.flush()) {
        drop(file);
        let _ = fs::remove_file(&tmp);
        return Err(format!("temp file write failed: {e}"));
    }
    drop(file);

    if let Err(e) = fs::rename(&tmp, path) {
        #[cfg(windows)]
        {
            std::thread::sleep(std::time::Duration::from_millis(15));
            if let Err(e2) = fs::rename(&tmp, path) {
                let _ = fs::remove_file(&tmp);
                return Err(format!("atomic rename failed: {e} / {e2}"));
            }
            return Ok(());
        }
        #[cfg(not(windows))]
        {
            let _ = fs::remove_file(&tmp);
            return Err(format!("atomic rename failed: {e}"));
        }
    }
    Ok(())
}

pub struct ConfigState {
    pub data: Mutex<Value>,
    pub file_path: PathBuf,
}

pub fn default_config() -> Value {
    json!({
        "window": {
            "width": 1280,
            "height": 720,
            "x": null,
            "y": null,
            "maximized": false
        },
        "system": {
            "alwaysOnTop": false,
            "tray": false,
            "trayClickPlayPause": false,
            "startAtLogin": false,
            "resumeLastTrack": false,
            "accentColor": "#eaddff",
            "gruvboxAccent": "#fabd2f",
            "proxy": "system",
            "localApiEnabled": false
        },
        "playback": {
            "videoId": "",
            "time": 0
        },
        "plugins": {
            "newDesign": {
                "enabled": true,
                "showYourMix": true,
                "limitShelves": true,
                "minimalCards": true,
                "preset": "oled",
                "css": ""
            },
            "adblocker": {
                "enabled": true,
                "hideUpgrade": true
            },
            "sponsorblock": {
                "enabled": false,
                "sponsor": true,
                "intro": true,
                "outro": true,
                "selfpromo": true,
                "interaction": true,
                "music_offtopic": true
            },
            "themes": {
                "enabled": false,
                "ambientGlow": false,
                "dynamicAccent": false,
                "blurNav": false,
                "glowOpacity": 35
            },
            "unobtrusive": {
                "enabled": true
            },
            "skipDisliked": {
                "enabled": true
            },
            "preciseVolume": {
                "enabled": false,
                "step": 2
            },
            "syncedLyrics": {
                "enabled": true,
                "provider": "auto",
                "fontSize": 18,
                "showTimeCodes": false
            },
            "playlistExport": {
                "enabled": true
            },
            "hideVideos": {
                "enabled": true
            },
            "uncut": {
                "enabled": true
            },
            "downloader": {
                "format": "m4a"
            },
            "visualizer": {
                "enabled": false,
                "mode": "bars",
                "opacity": 65,
                "height": 54
            },
            "customCss": {
                "enabled": false,
                "preset": "none",
                "css": ""
            }
        }
    })
}

const MAX_MERGE_DEPTH: usize = 8;
const MAX_MERGE_KEYS: usize = 128;
const MAX_PATCH_BYTES: usize = 256 * 1024;
const MAX_CONFIG_BYTES: usize = 512 * 1024;
const MAX_CORRUPT_BACKUPS: usize = 3;

fn deep_merge(target: &mut Value, source: &Value) {
    deep_merge_bounded(target, source, 0);
}

fn deep_merge_bounded(target: &mut Value, source: &Value, depth: usize) {
    if depth >= MAX_MERGE_DEPTH {
        return;
    }
    match (target, source) {
        (Value::Object(t), Value::Object(s)) => {
            for (k, v) in s.iter().take(MAX_MERGE_KEYS) {
                if v.is_object() {
                    deep_merge_bounded(
                        t.entry(k.clone()).or_insert_with(|| Value::Object(Map::new())),
                        v,
                        depth + 1,
                    );
                } else {
                    t.insert(k.clone(), v.clone());
                }
            }
        }
        (t, s) => *t = s.clone(),
    }
}

const LEGACY_CONFIG_DIRS: &[&str] = &[
    "com.ytmrust.desktop",
    "com.mmsalww.dev.betamusic.desktop",
    "com.mmsalww.dev.bettermusic.desktop",
    "ytm-rust",
    "better-music",
    "beta-music",
];

fn prune_corrupt_backups(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut baks: Vec<(std::time::SystemTime, PathBuf)> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            if name.starts_with("ytm-rust-config.corrupt.") && name.ends_with(".bak") {
                let modified = e
                    .metadata()
                    .and_then(|m| m.modified())
                    .unwrap_or(std::time::UNIX_EPOCH);
                Some((modified, e.path()))
            } else {
                None
            }
        })
        .collect();
    if baks.len() <= MAX_CORRUPT_BACKUPS {
        return;
    }
    baks.sort_by_key(|a| std::cmp::Reverse(a.0));
    for (_, path) in baks.into_iter().skip(MAX_CORRUPT_BACKUPS) {
        let _ = fs::remove_file(path);
    }
}

fn find_legacy_config(current_dir: &Path) -> Option<PathBuf> {
    let parent = current_dir.parent()?;
    for name in LEGACY_CONFIG_DIRS {
        let candidate = parent.join(name).join("ytm-rust-config.json");
        if candidate.is_file() && candidate.parent() != Some(current_dir) {
            return Some(candidate);
        }
    }
    None
}

impl ConfigState {
    pub fn load(dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dir);
        let file_path = dir.join("ytm-rust-config.json");
        let mut data = default_config();

        let mut needs_initial_write = false;
        if let Ok(raw) = fs::read_to_string(&file_path) {
            if let Ok(parsed) = serde_json::from_str::<Value>(&raw) {
                deep_merge(&mut data, &parsed);
            } else {
                // Backup corrupt config with timestamp so previous backups are never overwritten
                let stamp = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                let bak = dir.join(format!("ytm-rust-config.corrupt.{stamp}.bak"));
                if let Err(e) = write_private_atomic(&bak, raw.as_bytes()) {
                    eprintln!("[YTMR] Failed to backup corrupt config: {e}");
                }
                prune_corrupt_backups(&dir);
            }
        } else {
            if let Some(legacy_path) = find_legacy_config(&dir) {
                if let Ok(raw) = fs::read_to_string(&legacy_path) {
                    if let Ok(parsed) = serde_json::from_str::<Value>(&raw) {
                        deep_merge(&mut data, &parsed);
                        eprintln!("[YTMR] Migrated config from {}", legacy_path.display());
                    }
                }
            }
            needs_initial_write = true;
        }

        let state = Self {
            data: Mutex::new(data.clone()),
            file_path,
        };
        if needs_initial_write {
            state.write_disk(&data);
        }
        state
    }

    fn write_disk(&self, val: &Value) {
        if let Ok(s) = serde_json::to_string_pretty(val) {
            if let Err(e) = write_private_atomic(&self.file_path, s.as_bytes()) {
                eprintln!("[YTMR] Failed to save config: {e}");
            }
        }
    }

    pub fn get_all(&self) -> Value {
        self.data
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| default_config())
    }

    pub fn get_sanitized(&self) -> Value {
        let mut val = self.get_all();
        if let Some(sys) = val.get_mut("system").and_then(Value::as_object_mut) {
            let api_enabled = sys
                .get("localApiEnabled")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            if !api_enabled {
                sys.remove("localApiToken");
            }
            if let Some(p) = sys.get("proxy").and_then(Value::as_str) {
                if p.contains('@') {
                    sys.insert("proxy".to_string(), json!("custom"));
                }
            }
        }
        val
    }

    pub fn flush_disk(&self) {
        let snapshot = self.data.lock().ok().map(|guard| guard.clone());
        if let Some(val) = snapshot {
            self.write_disk(&val);
        }
    }

    pub fn replace_merged(&self, patch: Value) -> Value {
        if !patch.is_object() {
            return self.get_sanitized();
        }
        let patch_size = serde_json::to_string(&patch)
            .map(|s| s.len())
            .unwrap_or(usize::MAX);
        if patch_size > MAX_PATCH_BYTES {
            return self.get_sanitized();
        }
        let snapshot = if let Ok(mut guard) = self.data.lock() {
            // Only plugins and playback may be updated via ytmr_save_config;
            // system and window state are managed exclusively by validated commands/events.
            let prev_system = guard.get("system").cloned();
            let prev_window = guard.get("window").cloned();

            let mut candidate = guard.clone();
            deep_merge(&mut candidate, &patch);

            if let Some(obj) = candidate.as_object_mut() {
                if let Some(v) = prev_system {
                    obj.insert("system".to_string(), v);
                }
                if let Some(v) = prev_window {
                    obj.insert("window".to_string(), v);
                }
            }

            let total_size = serde_json::to_string(&candidate)
                .map(|s| s.len())
                .unwrap_or(usize::MAX);
            if total_size > MAX_CONFIG_BYTES {
                return self.get_sanitized();
            }

            *guard = candidate.clone();
            Some(candidate)
        } else {
            None
        };
        if let Some(val) = snapshot {
            self.write_disk(&val);
        }
        self.get_sanitized()
    }

    pub fn get_path(&self, dot_path: &str) -> Value {
        let guard = match self.data.lock() {
            Ok(g) => g,
            Err(_) => return Value::Null,
        };
        let mut cur = &*guard;
        for part in dot_path.split('.') {
            match cur.get(part) {
                Some(v) => cur = v,
                None => return Value::Null,
            }
        }
        cur.clone()
    }

    pub fn set_path_memory(&self, dot_path: &str, value: Value) {
        if let Ok(mut guard) = self.data.lock() {
            let parts: Vec<&str> = dot_path.split('.').collect();
            let mut cur = &mut *guard;
            for part in &parts[..parts.len().saturating_sub(1)] {
                if !cur.is_object() {
                    *cur = Value::Object(Map::new());
                }
                cur = cur
                    .as_object_mut()
                    .unwrap()
                    .entry((*part).to_string())
                    .or_insert_with(|| Value::Object(Map::new()));
            }
            if let Some(last) = parts.last() {
                if !cur.is_object() {
                    *cur = Value::Object(Map::new());
                }
                cur.as_object_mut().unwrap().insert((*last).to_string(), value);
            }
        }
    }

    pub fn set_path(&self, dot_path: &str, value: Value) {
        self.set_path_memory(dot_path, value);
        self.flush_disk();
    }

    pub fn get_bool(&self, dot_path: &str, default: bool) -> bool {
        self.get_path(dot_path).as_bool().unwrap_or(default)
    }

    pub fn get_f64(&self, dot_path: &str, default: f64) -> f64 {
        self.get_path(dot_path).as_f64().unwrap_or(default)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_window_and_api_defaults() {
        let cfg = default_config();
        assert_eq!(cfg.pointer("/window/width").and_then(Value::as_u64), Some(1280));
        assert_eq!(cfg.pointer("/window/height").and_then(Value::as_u64), Some(720));
        assert_eq!(cfg.pointer("/system/localApiEnabled").and_then(Value::as_bool), Some(false));
    }

    #[test]
    fn deep_merge_respects_depth_limit() {
        let mut target = json!({});
        let mut nested = json!("leaf");
        for _ in 0..12 {
            nested = json!({ "a": nested });
        }
        deep_merge(&mut target, &nested);
        // Should stop before depth 12
        let mut cur = &target;
        let mut depth = 0;
        while let Some(next) = cur.get("a") {
            cur = next;
            depth += 1;
        }
        assert_eq!(depth, MAX_MERGE_DEPTH);
    }
}
