use serde_json::{json, Map, Value};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

pub struct ConfigState {
    pub data: Mutex<Value>,
    pub file_path: PathBuf,
}

pub fn default_config() -> Value {
    json!({
        "window": {
            "width": 1240,
            "height": 780,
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
            "localApiEnabled": true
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
                if let Err(e) = fs::write(&bak, &raw) {
                    eprintln!("[YTMR] Failed to backup corrupt config: {e}");
                }
            }
        } else {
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
            let stamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let tmp = self.file_path.with_extension(format!("json.{}.{}.tmp", std::process::id(), stamp));
            if let Err(e) = fs::write(&tmp, &s) {
                eprintln!("[YTMR] Failed to write temp config: {e}");
                return;
            }
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
            }
            if let Err(e) = fs::rename(&tmp, &self.file_path) {
                std::thread::sleep(std::time::Duration::from_millis(15));
                if let Err(e2) = fs::rename(&tmp, &self.file_path) {
                    eprintln!("[YTMR] Failed to replace config atomically: {e} / {e2}");
                    let _ = fs::remove_file(&tmp);
                }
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
        if let Ok(guard) = self.data.lock() {
            self.write_disk(&guard);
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
        if let Ok(mut guard) = self.data.lock() {
            // Only plugins and playback may be updated via ytmr_save_config;
            // system and window state are managed exclusively by validated commands/events.
            let prev_system = guard.get("system").cloned();
            let prev_window = guard.get("window").cloned();

            deep_merge(&mut guard, &patch);

            if let Some(obj) = guard.as_object_mut() {
                if let Some(v) = prev_system {
                    obj.insert("system".to_string(), v);
                }
                if let Some(v) = prev_window {
                    obj.insert("window".to_string(), v);
                }
            }
            self.write_disk(&guard);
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
