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
use std::sync::{Mutex, MutexGuard};
use std::time::SystemTime;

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

/// Modification time and size of a file.
type Stamp = (SystemTime, u64);

fn stamp(p: &Path) -> Option<Stamp> {
    let m = fs::metadata(p).ok()?;
    Some((m.modified().ok()?, m.len()))
}

pub struct Store {
    pub dir: PathBuf,
    pub portable: bool,
    state: Mutex<State>,
    /// state.json as it was when last read or written here.
    seen: Mutex<Option<Stamp>>,
    settings: Mutex<Value>,
    /// settings.json as it was when last read or written here.
    settings_seen: Mutex<Option<Stamp>>,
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

/// Reads `<name>.json`. A file that exists but cannot be parsed is renamed and kept,
/// never overwritten: it holds the only copy of what reverts restore, or of the settings.
fn read_kept<T: for<'de> Deserialize<'de> + Default>(
    dir: &Path,
    name: &str,
) -> (T, Option<String>) {
    let path = dir.join(format!("{name}.json"));
    let Ok(text) = fs::read_to_string(&path) else {
        return (T::default(), None);
    };
    match serde_json::from_str(&text) {
        Ok(s) => (s, None),
        Err(_) => {
            let kept = format!(
                "{name}.unreadable-{}.json",
                Utc::now().format("%Y%m%d-%H%M%S")
            );
            let _ = fs::rename(&path, dir.join(&kept));
            (T::default(), Some(kept))
        }
    }
}

/// Write to a temporary file, flush it to disk, then rename over the target.
/// Without the flush, a power loss right after the rename can leave an empty file.
pub fn write_atomic(p: &Path, data: &str) -> std::io::Result<()> {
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
    // The newest line is always kept, however long it is.
    while first > 0 && (first == lines.len() || size + (lines[first - 1].len() as u64) < max / 2) {
        first -= 1;
        size += lines[first].len() as u64 + 1;
    }
    let kept: String = lines[first..].iter().map(|l| format!("{l}\n")).collect();
    let _ = write_atomic(path, &kept);
}

/// Loads `path` into `slot` when it changed since `seen`. True when it did.
fn reread<T: for<'de> Deserialize<'de>>(
    path: &Path,
    slot: &mut T,
    seen: &Mutex<Option<Stamp>>,
) -> bool {
    let now = stamp(path);
    let mut seen = seen.lock().unwrap();
    if now.is_none() || now == *seen {
        return false;
    }
    let new = fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok());
    let Some(new) = new else { return false };
    *slot = new;
    *seen = now;
    true
}

impl Store {
    pub fn open(dir: PathBuf, portable: bool) -> Self {
        let _ = fs::create_dir_all(&dir);
        let (state, unreadable) = read_kept::<State>(&dir, "state");
        let (settings, bad_settings) =
            read_kept::<serde_json::Map<String, Value>>(&dir, "settings");
        let seen = stamp(&dir.join("state.json"));
        let settings_seen = stamp(&dir.join("settings.json"));
        let store = Store {
            dir,
            portable,
            state: Mutex::new(state),
            seen: Mutex::new(seen),
            settings: Mutex::new(Value::Object(settings)),
            settings_seen: Mutex::new(settings_seen),
            log_lock: Mutex::new(()),
        };
        if let Some(kept) = unreadable {
            store.log(
                "error",
                "state",
                &format!("state.json could not be read and was kept as {kept}. Changes recorded before this are not listed."),
            );
        }
        if let Some(kept) = bad_settings {
            store.log(
                "error",
                "settings",
                &format!("settings.json could not be read and was kept as {kept}. Lathe started with its default settings."),
            );
        }
        store
    }

    fn save_state(&self, s: &State) -> std::io::Result<()> {
        let path = self.dir.join("state.json");
        write_atomic(&path, &serde_json::to_string_pretty(s).unwrap())?;
        *self.seen.lock().unwrap() = stamp(&path);
        Ok(())
    }

    /// The recorded changes, read again when another Lathe process (the command
    /// line, or the window while Guard runs) saved them since.
    /// shortcut: two processes saving within the same moment can still lose one
    /// record; use a lock file if both ever apply tweaks at once.
    fn state(&self) -> MutexGuard<'_, State> {
        let mut s = self.state.lock().unwrap();
        reread(&self.dir.join("state.json"), &mut *s, &self.seen);
        s
    }

    /// The settings, read again like `state` when another process saved them.
    fn settings_now(&self) -> MutexGuard<'_, Value> {
        let mut s = self.settings.lock().unwrap();
        let mut map = serde_json::Map::new();
        if reread(
            &self.dir.join("settings.json"),
            &mut map,
            &self.settings_seen,
        ) {
            *s = Value::Object(map);
        }
        s
    }

    /// Other tweaks in the same group that Lathe applied.
    fn replaced_by<'a>(&self, cat: &'a [Tweak], t: &Tweak) -> Vec<&'a Tweak> {
        cat.iter()
            .filter(|o| t.group.is_some() && o.group == t.group && o.id != t.id)
            .filter(|o| self.record(&o.id).is_some())
            .collect()
    }

    /// Apply a tweak after reverting the others of its group, so only one of
    /// them counts as applied and its record holds the original state.
    pub fn apply_in_group(
        &self,
        ops: &dyn SystemOps,
        cat: &[Tweak],
        t: &Tweak,
    ) -> Result<(), String> {
        for o in self.replaced_by(cat, t) {
            self.revert_tweak(ops, cat, o)
                .map_err(|e| format!("could not revert {} first: {e}", o.id))?;
            self.log("revert", &o.id, &format!("replaced by {}", t.id));
        }
        self.apply_tweak(ops, t)
    }

    /// Revert a tweak and drop its record. Returns what it went back to.
    pub fn revert_tweak(
        &self,
        ops: &dyn SystemOps,
        cat: &[Tweak],
        t: &Tweak,
    ) -> Result<&'static str, String> {
        let rec = self.record(&t.id);
        if rec.is_none() && !self.replaced_by(cat, t).is_empty() {
            // Windows defaults would switch off the tweak that replaced it.
            return Ok("already replaced");
        }
        engine::revert(ops, t, rec.as_ref().map(|r| r.prev.as_slice()))
            .map_err(|e| e.to_string())?;
        self.clear_record(&t.id);
        Ok(if rec.is_some() {
            "reverted to recorded state"
        } else {
            "reverted to Windows defaults"
        })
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

    pub fn read_snapshot<T: for<'de> Deserialize<'de>>(&self) -> Option<T> {
        let text = fs::read_to_string(self.dir.join("snapshot.json")).ok()?;
        serde_json::from_str(&text).ok()
    }

    pub fn write_snapshot(&self, s: &impl Serialize) -> std::io::Result<()> {
        write_atomic(
            &self.dir.join("snapshot.json"),
            &serde_json::to_string(s).unwrap(),
        )
    }

    pub fn record(&self, id: &str) -> Option<Record> {
        self.state().applied.get(id).cloned()
    }

    pub fn applied_ids(&self) -> Vec<String> {
        self.state().applied.keys().cloned().collect()
    }

    /// Store a record; on a failed save the record is dropped again, so memory matches disk.
    pub fn set_record(&self, id: &str, prev: Vec<Prev>) -> std::io::Result<()> {
        let mut s = self.state();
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
        let mut s = self.state();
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
        self.state().applied.clone()
    }

    pub fn settings(&self) -> Value {
        self.settings_now().clone()
    }

    pub fn setting_bool(&self, key: &str) -> bool {
        self.settings_now()
            .get(key)
            .and_then(Value::as_bool)
            .unwrap_or(false)
    }

    pub fn setting_str(&self, key: &str) -> Option<String> {
        self.settings_now()
            .get(key)
            .and_then(Value::as_str)
            .map(String::from)
    }

    /// Shallow-merge `patch` into settings and persist.
    pub fn patch_settings(&self, patch: Value) -> Value {
        let mut s = self.settings_now();
        if let (Some(obj), Some(p)) = (s.as_object_mut(), patch.as_object()) {
            for (k, v) in p {
                obj.insert(k.clone(), v.clone());
            }
        }
        let path = self.dir.join("settings.json");
        match write_atomic(&path, &serde_json::to_string_pretty(&*s).unwrap()) {
            Ok(()) => *self.settings_seen.lock().unwrap() = stamp(&path),
            Err(e) => self.log(
                "error",
                "settings",
                &format!("settings could not be saved: {e}"),
            ),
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
    use crate::sys::{mock::MockOps, RegValue};

    fn dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lathe-store-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn two_processes_keep_each_others_records() {
        let d = dir("two");
        let (gui, cli) = (Store::open(d.clone(), false), Store::open(d.clone(), false));
        gui.set_record("a", vec![]).unwrap();
        cli.set_record("bb", vec![]).unwrap();
        gui.set_record("ccc", vec![]).unwrap();
        assert_eq!(cli.applied_ids(), ["a", "bb", "ccc"]);
        cli.clear_record("a");
        assert!(gui.record("a").is_none());
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn two_processes_keep_each_others_settings() {
        let d = dir("two-settings");
        let (gui, cli) = (Store::open(d.clone(), false), Store::open(d.clone(), false));
        gui.patch_settings(json!({ "theme": "ember" }));
        cli.patch_settings(json!({ "activeProfile": "p1" }));
        gui.patch_settings(json!({ "dryRun": true }));
        assert_eq!(cli.setting_str("theme").as_deref(), Some("ember"));
        assert_eq!(gui.setting_str("activeProfile").as_deref(), Some("p1"));
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn unreadable_settings_are_kept() {
        for bad in ["{ not json", "[]"] {
            let d = dir("settings");
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("settings.json"), bad).unwrap();
            let s = Store::open(d.clone(), false);
            s.patch_settings(json!({ "a": true }));
            assert!(s.setting_bool("a"));
            let kept = fs::read_dir(&d).unwrap().flatten().find(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("settings.unreadable-")
            });
            assert_eq!(fs::read_to_string(kept.unwrap().path()).unwrap(), bad);
            fs::remove_dir_all(d).unwrap();
        }
    }

    #[test]
    fn tweaks_in_a_group_replace_each_other() {
        const P: &str = "HKCU\\Software\\LatheTest";
        let plan = |id: &str, v: u32| -> Tweak {
            serde_json::from_value(json!({
                "id": id, "category": "power", "risk": "safe", "verified": "", "group": "plan",
                "os": { "win10": true, "win11": true },
                "actions": [{ "type": "reg", "path": P, "name": "Plan", "set": { "kind": "dword", "value": v } }]
            }))
            .unwrap()
        };
        let cat = [plan("x", 1), plan("y", 2)];
        let ops = MockOps::new().with_value(P, "Plan", RegValue::Dword(9));
        let d = dir("group");
        let s = Store::open(d.clone(), false);
        let value = || ops.reg_get(P, "Plan").unwrap();
        s.apply_in_group(&ops, &cat, &cat[0]).unwrap();
        s.apply_in_group(&ops, &cat, &cat[1]).unwrap();
        assert_eq!(s.applied_ids(), ["y"]);
        // Reverting the replaced one, as a profile switch does, leaves y alone.
        assert_eq!(
            s.revert_tweak(&ops, &cat, &cat[0]).unwrap(),
            "already replaced"
        );
        assert_eq!(value(), Some(RegValue::Dword(2)));
        s.revert_tweak(&ops, &cat, &cat[1]).unwrap();
        assert_eq!(value(), Some(RegValue::Dword(9)));
        fs::remove_dir_all(d).unwrap();
    }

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
