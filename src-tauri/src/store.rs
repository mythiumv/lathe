//! Local persistence: data directory, change log, activity and network logs,
//! settings and benchmark snapshots. All files are plain JSON.

use crate::engine::Prev;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    pub applied_at: DateTime<Utc>,
    pub prev: Vec<Prev>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct State {
    pub applied: BTreeMap<String, Record>,
}

pub struct Store {
    pub dir: PathBuf,
    pub portable: bool,
    state: Mutex<State>,
    settings: Mutex<Value>,
}

/// Portable when a `portable` marker file sits next to the executable or the
/// executable name contains "portable".
pub fn locate() -> (PathBuf, bool) {
    let exe = std::env::current_exe().unwrap_or_default();
    let exe_dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
    let name = exe
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if exe_dir.join("portable").exists() || name.contains("portable") {
        return (exe_dir.join("LatheData"), true);
    }
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or(exe_dir);
    (base.join("Lathe"), false)
}

fn read_json<T: for<'de> Deserialize<'de> + Default>(p: &Path) -> T {
    fs::read_to_string(p)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write_atomic(p: &Path, data: &str) -> std::io::Result<()> {
    let tmp = p.with_extension("tmp");
    fs::write(&tmp, data)?;
    fs::rename(tmp, p)
}

impl Store {
    pub fn open(dir: PathBuf, portable: bool) -> Self {
        let _ = fs::create_dir_all(&dir);
        let state = read_json(&dir.join("state.json"));
        let settings: Value =
            read_json::<Option<Value>>(&dir.join("settings.json")).unwrap_or(json!({}));
        Store {
            dir,
            portable,
            state: Mutex::new(state),
            settings: Mutex::new(settings),
        }
    }

    fn save_state(&self, s: &State) {
        let _ = write_atomic(
            &self.dir.join("state.json"),
            &serde_json::to_string_pretty(s).unwrap(),
        );
    }

    pub fn record(&self, id: &str) -> Option<Record> {
        self.state.lock().unwrap().applied.get(id).cloned()
    }

    pub fn applied_ids(&self) -> Vec<String> {
        self.state.lock().unwrap().applied.keys().cloned().collect()
    }

    pub fn set_record(&self, id: &str, prev: Vec<Prev>) {
        let mut s = self.state.lock().unwrap();
        s.applied.insert(
            id.into(),
            Record {
                applied_at: Utc::now(),
                prev,
            },
        );
        self.save_state(&s);
    }

    pub fn clear_record(&self, id: &str) {
        let mut s = self.state.lock().unwrap();
        s.applied.remove(id);
        self.save_state(&s);
    }

    pub fn changes(&self) -> BTreeMap<String, Record> {
        self.state.lock().unwrap().applied.clone()
    }

    pub fn settings(&self) -> Value {
        self.settings.lock().unwrap().clone()
    }

    pub fn setting_bool(&self, key: &str) -> bool {
        self.settings
            .lock()
            .unwrap()
            .get(key)
            .and_then(Value::as_bool)
            .unwrap_or(false)
    }

    pub fn setting_str(&self, key: &str) -> Option<String> {
        self.settings
            .lock()
            .unwrap()
            .get(key)
            .and_then(Value::as_str)
            .map(String::from)
    }

    /// Shallow-merge `patch` into settings and persist.
    pub fn patch_settings(&self, patch: Value) -> Value {
        let mut s = self.settings.lock().unwrap();
        if let (Some(obj), Some(p)) = (s.as_object_mut(), patch.as_object()) {
            for (k, v) in p {
                obj.insert(k.clone(), v.clone());
            }
        }
        let _ = write_atomic(
            &self.dir.join("settings.json"),
            &serde_json::to_string_pretty(&*s).unwrap(),
        );
        s.clone()
    }

    fn append(&self, file: &str, mut entry: Value) {
        entry["ts"] = json!(Utc::now().to_rfc3339());
        if let Ok(mut f) = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(self.dir.join(file))
        {
            let _ = writeln!(f, "{entry}");
        }
    }

    fn tail(&self, file: &str, limit: usize) -> Vec<Value> {
        let text = fs::read_to_string(self.dir.join(file)).unwrap_or_default();
        let lines: Vec<&str> = text.lines().collect();
        lines[lines.len().saturating_sub(limit)..]
            .iter()
            .rev()
            .filter_map(|l| serde_json::from_str(l).ok())
            .collect()
    }

    pub fn log(&self, kind: &str, target: &str, message: &str) {
        self.append(
            "activity.jsonl",
            json!({ "kind": kind, "target": target, "message": message }),
        );
    }

    pub fn activity(&self, limit: usize) -> Vec<Value> {
        self.tail("activity.jsonl", limit)
    }

    pub fn log_network(&self, method: &str, url: &str, purpose: &str, result: &str) {
        self.append(
            "network.jsonl",
            json!({ "method": method, "url": url, "purpose": purpose, "result": result }),
        );
    }

    pub fn network(&self) -> Vec<Value> {
        self.tail("network.jsonl", 5000)
    }

    pub fn benchmarks(&self) -> Vec<Value> {
        read_json(&self.dir.join("benchmarks.json"))
    }

    pub fn save_benchmarks(&self, list: &[Value]) {
        let _ = write_atomic(
            &self.dir.join("benchmarks.json"),
            &serde_json::to_string_pretty(list).unwrap(),
        );
    }
}
