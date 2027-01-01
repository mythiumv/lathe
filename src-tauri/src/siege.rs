//! Rainbow Six Siege: its settings file and the reports of its benchmark.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

/// Settings Lathe may change, with their section.
const KEYS: [(&str, &str); 9] = [
    ("DISPLAY", "FPSLimit"),
    ("DISPLAY", "NVReflex"),
    ("DISPLAY_SETTINGS", "VSync"),
    ("CUSTOM_QUALITY", "Lighting"),
    ("CUSTOM_QUALITY", "Shadow"),
    ("CUSTOM_QUALITY", "Reflection"),
    ("CUSTOM_QUALITY", "AO"),
    ("CUSTOM_QUALITY", "LensEffects"),
    ("CUSTOM_QUALITY", "DOF"),
];
/// Settings that are only read.
const INFO: [(&str, &str); 2] = [
    ("DISPLAY_SETTINGS", "RefreshRate"),
    ("QUALITY", "OverallQualityLevelName"),
];
const REPORTS: usize = 10;
const REPORT_MAX_BYTES: u64 = 8 << 20;

/// What Lathe changed: setting to (before, after).
#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
pub struct Undo {
    pub path: PathBuf,
    pub changes: BTreeMap<String, (String, String)>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    /// Local time without a zone, which JavaScript reads as local time.
    pub ts: String,
    pub avg: f64,
    pub min: f64,
    pub max: f64,
    pub cpu_ms: f64,
    pub gpu_ms: f64,
    pub settings: BTreeMap<String, String>,
}

/// The settings file of the account that played last.
pub fn find(documents: &Path) -> Option<PathBuf> {
    fs::read_dir(root(documents))
        .ok()?
        .flatten()
        .map(|e| e.path().join("GameSettings.ini"))
        .filter_map(|p| Some((fs::metadata(&p).ok()?.modified().ok()?, p)))
        .max()
        .map(|(_, p)| p)
}

fn root(documents: &Path) -> PathBuf {
    documents.join("My Games").join("Rainbow Six - Siege")
}

/// Every `key=value` line as (section, key, value, line number).
fn entries(text: &str) -> impl Iterator<Item = (&str, &str, &str, usize)> {
    let mut section = "";
    text.lines().enumerate().filter_map(move |(i, line)| {
        let line = line.trim();
        if let Some(s) = line.strip_prefix('[').and_then(|s| s.strip_suffix(']')) {
            section = s;
            return None;
        }
        let (k, v) = line.split_once('=').filter(|_| !line.starts_with(';'))?;
        Some((section, k.trim(), v.trim(), i))
    })
}

pub fn read(text: &str) -> BTreeMap<String, String> {
    entries(text)
        .filter(|(s, k, ..)| KEYS.contains(&(s, k)) || INFO.contains(&(s, k)))
        .map(|(_, k, v, _)| (k.into(), v.into()))
        .collect()
}

/// The text with `changes` made and nothing else touched.
pub fn write(text: &str, changes: &BTreeMap<String, String>) -> Result<String, String> {
    let mut lines: Vec<String> = text.split_inclusive('\n').map(String::from).collect();
    for (key, value) in changes {
        if !KEYS.iter().any(|(_, k)| k == key) || value.parse::<i32>().is_err() {
            return Err(format!("{key} cannot be set to {value}"));
        }
        let (.., i) = entries(text)
            .find(|(s, k, ..)| k == key && KEYS.contains(&(s, k)))
            .ok_or_else(|| format!("{key} is not in the settings file"))?;
        let end = &lines[i][lines[i].trim_end().len()..];
        lines[i] = format!("{key}={value}{end}");
    }
    Ok(lines.concat())
}

/// Adds `changes` to an undo record. The oldest "before" counts.
pub fn remember(
    undo: &mut Undo,
    path: &Path,
    now: &BTreeMap<String, String>,
    changes: &BTreeMap<String, String>,
) {
    if undo.path != path {
        *undo = Undo {
            path: path.into(),
            ..Default::default()
        };
    }
    for (k, to) in changes {
        let Some(current) = now.get(k) else { continue };
        let before = match undo.changes.get(k) {
            // Changed in the game since, so that is what undo should go back to.
            Some((from, to)) if to == current => from.clone(),
            _ => current.clone(),
        };
        undo.changes.insert(k.clone(), (before, to.clone()));
    }
    undo.changes.retain(|_, (from, to)| from != to);
}

/// What undo writes: settings that still have the value Lathe gave them.
pub fn back(undo: &Undo, now: &BTreeMap<String, String>) -> BTreeMap<String, String> {
    undo.changes
        .iter()
        .filter(|(k, (_, to))| now.get(*k) == Some(to))
        .map(|(k, (from, _))| (k.clone(), from.clone()))
        .collect()
}

/// The newest benchmark reports, newest first.
pub fn reports(documents: &Path) -> Vec<Report> {
    let Ok(dir) = fs::read_dir(root(documents).join("Benchmark")) else {
        return vec![];
    };
    // Names look like Benchmark-2026.10.03-05.16.14.html, so they sort by time.
    let mut files: Vec<(String, PathBuf)> = dir
        .flatten()
        .filter(|e| e.metadata().is_ok_and(|m| m.len() <= REPORT_MAX_BYTES))
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let stamp = name.strip_prefix("Benchmark-")?.strip_suffix(".html")?;
            let (day, time) = stamp.split_once('-')?;
            let ts = format!("{}T{}", day.replace('.', "-"), time.replace('.', ":"));
            chrono::NaiveDateTime::parse_from_str(&ts, "%Y-%m-%dT%H:%M:%S").ok()?;
            Some((ts, e.path()))
        })
        .collect();
    files.sort_by(|a, b| b.cmp(a));
    files
        .into_iter()
        .take(REPORTS)
        .filter_map(|(ts, p)| report(ts, &String::from_utf8_lossy(&fs::read(p).ok()?)))
        .collect()
}

/// A report is a page with its numbers in script variables.
fn report(ts: String, html: &str) -> Option<Report> {
    let var = |name: &str| {
        html.lines().find_map(|l| {
            let rest = l.trim().strip_prefix("var ")?.strip_prefix(name)?;
            Some(
                rest.trim_start()
                    .strip_prefix('=')?
                    .trim()
                    .trim_end_matches(';'),
            )
        })
    };
    let list = |name: &str| -> Option<Vec<f64>> {
        let inner = var(name)?.strip_prefix('[')?.strip_suffix(']')?;
        let v: Vec<f64> = inner
            .split(',')
            .filter_map(|n| n.trim().parse().ok())
            .collect();
        (!v.is_empty()).then_some(v)
    };
    let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len() as f64;
    let fps = list("dataPointsFPS")?;
    // ["Resolution", resolution, resolution1, ...]: label, variable, same of the run before.
    let names = var("changlistArray").and_then(|v| v.strip_prefix('[')?.strip_suffix(']'));
    let names: Vec<&str> = names
        .unwrap_or_default()
        .split(',')
        .map(str::trim)
        .collect();
    Some(Report {
        ts,
        avg: mean(&fps),
        min: fps.iter().copied().fold(f64::INFINITY, f64::min),
        max: fps.iter().copied().fold(0.0, f64::max),
        cpu_ms: mean(&list("dataPointsCPU_time")?),
        gpu_ms: mean(&list("dataPointsGPU_time")?),
        settings: names
            .chunks_exact(3)
            .filter_map(|c| {
                let value = var(c[1])?.trim_matches('"');
                Some((c[0].trim_matches('"').to_string(), value.to_string()))
            })
            .collect(),
    })
}

pub fn is_running(processes: &[String]) -> bool {
    processes
        .iter()
        .any(|p| p.to_ascii_lowercase().starts_with("rainbowsix"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const INI: &str = "[DISPLAY]\r\n;FPSLimit => text\r\nFPSLimit=0\r\nNVReflex=1\r\n[DISPLAY_SETTINGS]\r\nVSync=1\r\nRefreshRate=169.99\r\n[CUSTOM_QUALITY]\r\nShadow=2\r\nAO=0\r\n[OTHER]\r\nShadow=7\r\n";

    fn map(l: &[(&str, &str)]) -> BTreeMap<String, String> {
        l.iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    #[test]
    fn changes_only_the_asked_lines() {
        let out = write(INI, &map(&[("Shadow", "0"), ("NVReflex", "2")])).unwrap();
        let expected = INI
            .replace("NVReflex=1", "NVReflex=2")
            .replace("Shadow=2", "Shadow=0");
        assert_eq!(out, expected);
        assert_eq!(read(&out)["Shadow"], "0");
        assert_eq!(read(&out)["RefreshRate"], "169.99");
        assert!(write(INI, &map(&[("DOF", "0")])).is_err(), "missing");
        assert!(
            write(INI, &map(&[("RefreshRate", "60")])).is_err(),
            "read only"
        );
        assert!(
            write(INI, &map(&[("Shadow", "0\n[X]")])).is_err(),
            "not a number"
        );
    }

    #[test]
    fn undo_goes_back_to_the_first_value_but_keeps_later_changes() {
        let mut undo = Undo::default();
        let p = Path::new("a");
        let now = map(&[("Shadow", "2"), ("AO", "1")]);
        remember(&mut undo, p, &now, &map(&[("Shadow", "1"), ("AO", "0")]));
        let now = map(&[("Shadow", "1"), ("AO", "0")]);
        remember(&mut undo, p, &now, &map(&[("Shadow", "0")]));
        // AO was then changed in the game.
        let now = map(&[("Shadow", "0"), ("AO", "2")]);
        assert_eq!(back(&undo, &now), map(&[("Shadow", "2")]));
        remember(&mut undo, p, &now, &map(&[("AO", "0")]));
        let now = map(&[("Shadow", "0"), ("AO", "0")]);
        assert_eq!(back(&undo, &now), map(&[("Shadow", "2"), ("AO", "2")]));
    }

    #[test]
    fn reads_a_benchmark_report() {
        let html = "<script>\n    //var dataPointsFPS = [1, 2];\n    var dataPointsFPS1 = [9.0];\n    var dataPointsFPS = [100.00,200.00,300.00];\n    var dataPointsCPU_time = [4.0,2.0];\n    var dataPointsGPU_time = [1.0];\n    var v_sync = \"Off\";\n    var changlistArray = [\"VSync\", v_sync, v_sync1, \"Gone\", gone, gone1];\n";
        let r = report("t".into(), html).unwrap();
        assert_eq!((r.avg, r.min, r.max), (200.0, 100.0, 300.0));
        assert_eq!((r.cpu_ms, r.gpu_ms), (3.0, 1.0));
        assert_eq!(r.settings, map(&[("VSync", "Off")]));
        assert!(report("t".into(), "<html>").is_none());
    }
}
