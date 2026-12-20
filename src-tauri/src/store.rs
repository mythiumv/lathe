//! Local persistence: data directory, change log, activity and network logs,
//! settings and benchmark snapshots. All files are plain JSON.

use crate::engine::{self, Prev, Tweak};
use crate::sys::SystemOps;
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
    /// Serialises log appends, so trimming a log cannot drop a line written at the same time.
    log_lock: Mutex<()>,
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

/// Reads state.json. A file that exists but cannot be parsed is renamed and kept,
/// never overwritten: it holds the only copy of what reverts restore.
fn read_state(dir: &Path) -> (State, Option<String>) {
    let path = dir.join("state.json");
    let Ok(text) = fs::read_to_string(&path) else {
        return (State::default(), None);
    };
    match serde_json::from_str(&text) {
        Ok(s) => (s, None),
        Err(_) => {
            let kept = format!(
                "state.unreadable-{}.json",
                Utc::now().format("%Y%m%d-%H%M%S")
            );
            let _ = fs::rename(&path, dir.join(&kept));
            (State::default(), Some(kept))
        }
    }
}

/// Write to a temporary file, flush it to disk, then rename over the target.
/// Without the flush, a power loss right after the rename can leave an empty file.
fn write_atomic(p: &Path, data: &str) -> std::io::Result<()> {
    let tmp = p.with_extension("tmp");
    let mut f = fs::File::create(&tmp)?;
    f.write_all(data.as_bytes())?;
    f.sync_all()?;
    drop(f);
    fs::rename(tmp, p)
}

/// Log files are trimmed to their newest half once they pass this size.
const LOG_MAX_BYTES: u64 = 2 * 1024 * 1024;

/// Keep the newest lines of a log that has grown past `max` bytes, about half of `max`.
fn trim_log(path: &Path, max: u64) {
    if fs::metadata(path).map(|m| m.len() <= max).unwrap_or(true) {
        return;
    }
    let Ok(text) = fs::read_to_string(path) else {
        return;
    };
    let lines: Vec<&str> = text.lines().collect();
    let (mut first, mut size) = (lines.len(), 0u64);
    while first > 0 && size + (lines[first - 1].len() as u64) < max / 2 {
        first -= 1;
        size += lines[first].len() as u64 + 1;
    }
    let kept: String = lines[first..].iter().map(|l| format!("{l}\n")).collect();
    let _ = write_atomic(path, &kept);
}

impl Store {
    pub fn open(dir: PathBuf, portable: bool) -> Self {
        let _ = fs::create_dir_all(&dir);
        let (state, unreadable) = read_state(&dir);
        let settings: Value =
            read_json::<Option<Value>>(&dir.join("settings.json")).unwrap_or(json!({}));
        let store = Store {
            dir,
            portable,
            state: Mutex::new(state),
            settings: Mutex::new(settings),
            log_lock: Mutex::new(()),
        };
        if let Some(kept) = unreadable {
            store.log(
                "error",
                "state",
                &format!("state.json could not be read and was kept as {kept}. Changes recorded before this are not listed."),
            );
        }
        store
    }

    fn save_state(&self, s: &State) -> std::io::Result<()> {
        write_atomic(
            &self.dir.join("state.json"),
            &serde_json::to_string_pretty(s).unwrap(),
        )
    }

    /// Apply a tweak and record what it replaced. The oldest record is kept, so
    /// applying again never loses the original state. If the record cannot be
    /// saved, the change is undone at once: Lathe never leaves a change it could
    /// not revert exactly.
    pub fn apply_tweak(&self, ops: &dyn SystemOps, t: &Tweak) -> Result<(), String> {
        let prev = engine::apply(ops, t).map_err(|e| e.to_string())?;
        if self.record(&t.id).is_some() {
            return Ok(());
        }
        if let Err(e) = self.set_record(&t.id, prev.clone()) {
            return Err(match engine::revert(ops, t, Some(&prev)) {
                Ok(()) => {
                    format!("could not save the previous state ({e}), so the change was undone")
                }
                Err(u) => format!(
                    "could not save the previous state ({e}), and undoing the change failed ({u})"
                ),
            });
        }
        Ok(())
    }

    pub fn record(&self, id: &str) -> Option<Record> {
        self.state.lock().unwrap().applied.get(id).cloned()
    }

    pub fn applied_ids(&self) -> Vec<String> {
        self.state.lock().unwrap().applied.keys().cloned().collect()
    }

    /// Store a record; on a failed save the record is dropped again, so memory matches disk.
    pub fn set_record(&self, id: &str, prev: Vec<Prev>) -> std::io::Result<()> {
        let mut s = self.state.lock().unwrap();
        s.applied.insert(
            id.into(),
            Record {
                applied_at: Utc::now(),
                prev,
            },
        );
        let saved = self.save_state(&s);
        if saved.is_err() {
            s.applied.remove(id);
        }
        saved
    }

    pub fn clear_record(&self, id: &str) {
        let mut s = self.state.lock().unwrap();
        s.applied.remove(id);
        if let Err(e) = self.save_state(&s) {
            drop(s);
            self.log(
                "error",
                id,
                &format!("reverted, but the record could not be removed: {e}"),
            );
        }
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
        if let Err(e) = write_atomic(
            &self.dir.join("settings.json"),
            &serde_json::to_string_pretty(&*s).unwrap(),
        ) {
            self.log(
                "error",
                "settings",
                &format!("settings could not be saved: {e}"),
            );
        }
        s.clone()
    }

    fn append(&self, file: &str, mut entry: Value) {
        entry["ts"] = json!(Utc::now().to_rfc3339());
        let _guard = self.log_lock.lock().unwrap_or_else(|e| e.into_inner());
        trim_log(&self.dir.join(file), LOG_MAX_BYTES);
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

    /// Log an entry that belongs to one apply or revert batch, so the history
    /// can show and undo batches as a whole.
    pub fn log_batch(&self, batch: &str, kind: &str, target: &str, message: &str) {
        self.append(
            "activity.jsonl",
            json!({ "kind": kind, "target": target, "message": message, "batch": batch }),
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trims_log_to_newest_lines() {
        let dir = std::env::temp_dir().join(format!("lathe-store-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("log.jsonl");
        let text: String = (0..100).map(|i| format!("line {i:03}\n")).collect(); // 9 bytes a line
        fs::write(&path, &text).unwrap();
        trim_log(&path, 1000); // under the limit: untouched
        assert_eq!(fs::read_to_string(&path).unwrap(), text);
        trim_log(&path, 180); // keeps 90 bytes: the newest 10 lines
        let kept = fs::read_to_string(&path).unwrap();
        assert_eq!(kept.lines().count(), 10);
        assert!(kept.starts_with("line 090\n") && kept.ends_with("line 099\n"));
        assert!(!dir.join("log.tmp").exists());
        fs::remove_dir_all(dir).unwrap();
    }
}
