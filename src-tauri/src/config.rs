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
            "x": -1,
            "y": -1,
            "maximized": false
        },
        "system": {
            "alwaysOnTop": false,
            "tray": false,
            "trayClickPlayPause": false,
            "startAtLogin": false,
            "resumeLastTrack": true,
            "accentColor": "#eaddff",
            "gruvboxAccent": "#fabd2f",
            "proxy": "system"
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
                "enabled": true,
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
                "enabled": true,
                "step": 2
            },
            "syncedLyrics": {
                "enabled": true,
                "provider": "auto",
                "fontSize": 18,
                "showTimeCodes": false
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

fn deep_merge(target: &mut Value, source: &Value) {
    match (target, source) {
        (Value::Object(t), Value::Object(s)) => {
            for (k, v) in s {
                if v.is_object() {
                    deep_merge(
                        t.entry(k.clone()).or_insert_with(|| Value::Object(Map::new())),
                        v,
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
            if let Err(e) = fs::rename(&tmp, &self.file_path) {
                eprintln!("[YTMR] Failed to replace config atomically: {e}");
                let _ = fs::remove_file(&tmp);
            }
        }
    }

    pub fn get_all(&self) -> Value {
        self.data
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| default_config())
    }

    pub fn replace_merged(&self, patch: Value) -> Value {
        if let Ok(mut guard) = self.data.lock() {
            deep_merge(&mut guard, &patch);
            self.write_disk(&guard);
            return guard.clone();
        }
        default_config()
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

    pub fn set_path(&self, dot_path: &str, value: Value) {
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
            self.write_disk(&guard);
        }
    }

    pub fn get_bool(&self, dot_path: &str, default: bool) -> bool {
        self.get_path(dot_path).as_bool().unwrap_or(default)
    }

    pub fn get_f64(&self, dot_path: &str, default: f64) -> f64 {
        self.get_path(dot_path).as_f64().unwrap_or(default)
    }
}
