//! Cleanup: scan known cache and temp locations, list exactly which files
//! would be deleted, and delete only files from that list.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: &'static str,
    /// Included in scheduled maintenance by default.
    pub safe: bool,
    /// Files newer than this many hours are skipped (likely in use).
    pub min_age_hours: u64,
    #[serde(skip)]
    roots: Vec<PathBuf>,
    #[serde(skip)]
    pattern: Option<&'static str>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub id: &'static str,
    pub safe: bool,
    pub min_age_hours: u64,
    pub files: usize,
    pub bytes: u64,
    pub roots: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileEntry {
    pub path: String,
    pub size: u64,
}

fn env(k: &str) -> PathBuf {
    std::env::var_os(k).map(PathBuf::from).unwrap_or_default()
}

/// Cache folders of every profile of a Chromium browser, the default one first.
fn chromium_caches(user_data: &Path) -> Vec<PathBuf> {
    let mut profiles = vec!["Default".to_string()];
    if let Ok(rd) = std::fs::read_dir(user_data) {
        profiles.extend(
            rd.flatten()
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .filter(|n| n.starts_with("Profile ")),
        );
    }
    profiles
        .iter()
        .flat_map(|p| ["Cache\\Cache_Data", "Code Cache"].map(|c| user_data.join(p).join(c)))
        .collect()
}

pub fn categories() -> Vec<Category> {
    let local = env("LOCALAPPDATA");
    let win = env("SystemRoot");
    let pdata = env("ProgramData");
    let sysdrive = PathBuf::from(format!(
        "{}\\",
        std::env::var("SystemDrive").unwrap_or("C:".into())
    ));
    let c = |id, safe, min_age_hours, roots: Vec<PathBuf>, pattern| Category {
        id,
        safe,
        min_age_hours,
        roots,
        pattern,
    };
    vec![
        c("userTemp", true, 24, vec![env("TEMP")], None),
        c("systemTemp", true, 24, vec![win.join("Temp")], None),
        c("thumbnails", true, 0, vec![local.join("Microsoft\\Windows\\Explorer")], Some("thumbcache_")),
        c("updateDownloads", true, 72, vec![win.join("SoftwareDistribution\\Download")], None),
        c("deliveryOptimization", true, 0, vec![win.join("ServiceProfiles\\NetworkService\\AppData\\Local\\Microsoft\\Windows\\DeliveryOptimization\\Cache")], None),
        c("crashDumps", true, 0, vec![local.join("CrashDumps"), win.join("Minidump")], None),
        c("errorReports", true, 0, vec![pdata.join("Microsoft\\Windows\\WER\\ReportArchive"), pdata.join("Microsoft\\Windows\\WER\\ReportQueue"), local.join("Microsoft\\Windows\\WER\\ReportArchive")], None),
        c("windowsLogs", false, 168, vec![win.join("Logs\\CBS"), win.join("Logs\\DISM"), win.join("Logs\\WindowsUpdate")], Some(".log")),
        c("directxShaders", true, 0, vec![local.join("D3DSCache")], None),
        c("gpuShaders", true, 0, vec![local.join("NVIDIA\\DXCache"), local.join("NVIDIA\\GLCache"), local.join("AMD\\DxCache"), local.join("AMD\\DxcCache"), local.join("Intel\\ShaderCache")], None),
        c("edgeCache", false, 0, chromium_caches(&local.join("Microsoft\\Edge\\User Data")), None),
        c("chromeCache", false, 0, chromium_caches(&local.join("Google\\Chrome\\User Data")), None),
        c("firefoxCache", false, 0, vec![local.join("Mozilla\\Firefox\\Profiles")], Some("cache2")),
        c("recycleBin", false, 0, vec![sysdrive.join("$Recycle.Bin")], None),
    ]
}

fn matches(cat: &Category, path: &Path) -> bool {
    match cat.pattern {
        None => true,
        Some("cache2") => path.components().any(|c| c.as_os_str() == "cache2"),
        Some(p) if p.starts_with('.') => path
            .extension()
            .is_some_and(|e| format!(".{}", e.to_string_lossy()).eq_ignore_ascii_case(p)),
        Some(p) => path
            .file_name()
            .is_some_and(|n| n.to_string_lossy().to_ascii_lowercase().starts_with(p)),
    }
}

fn walk(dir: &Path, out: &mut Vec<(PathBuf, u64, SystemTime)>, depth: usize) {
    if depth > 12 {
        return;
    }
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let Ok(ft) = e.file_type() else { continue };
        // Never follow links or junctions.
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            walk(&e.path(), out, depth + 1);
        } else if let Ok(m) = e.metadata() {
            out.push((e.path(), m.len(), m.modified().unwrap_or(SystemTime::now())));
        }
    }
}

/// Folders whose contents are never cleaned, even if an environment variable
/// points a cleanup root at them.
fn protected() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = [
        "USERPROFILE",
        "SystemRoot",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
        "LOCALAPPDATA",
        "APPDATA",
        "PUBLIC",
    ]
    .iter()
    .filter_map(|k| std::env::var_os(k).map(PathBuf::from))
    .collect();
    if let Some(w) = std::env::var_os("SystemRoot") {
        v.push(PathBuf::from(w).join("System32"));
    }
    v
}

/// A cleanup root must be an absolute folder below a drive root and not an
/// important folder. A missing environment variable would otherwise give a
/// relative path, resolved against whatever the current folder is. The user
/// temp root must also look like a temp folder, because TEMP is user-editable.
fn safe_root(cat: &Category, r: &Path) -> bool {
    let norm = |p: &Path| {
        p.to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .to_ascii_lowercase()
    };
    let below_drive_root = r.is_absolute() && r.components().count() >= 3;
    let important = protected().iter().any(|p| norm(p) == norm(r));
    let temp_like = cat.id != "userTemp"
        || r.file_name().is_some_and(|n| {
            let n = n.to_string_lossy().to_ascii_lowercase();
            n.contains("temp") || n.contains("tmp")
        });
    below_drive_root && !important && temp_like
}

pub fn files(cat: &Category) -> Vec<FileEntry> {
    let cutoff = SystemTime::now() - Duration::from_secs(cat.min_age_hours * 3600);
    let mut raw = Vec::new();
    for r in &cat.roots {
        if !safe_root(cat, r) {
            continue;
        }
        walk(r, &mut raw, 0);
    }
    raw.into_iter()
        .filter(|(p, _, m)| *m <= cutoff && matches(cat, p))
        .filter(|(p, _, _)| {
            !(cat.id == "recycleBin"
                && p.file_name()
                    .is_some_and(|n| n.eq_ignore_ascii_case("desktop.ini")))
        })
        .map(|(p, size, _)| FileEntry {
            path: p.to_string_lossy().into_owned(),
            size,
        })
        .collect()
}

pub fn scan() -> Vec<ScanResult> {
    categories()
        .iter()
        .map(|c| {
            let f = files(c);
            ScanResult {
                id: c.id,
                safe: c.safe,
                min_age_hours: c.min_age_hours,
                files: f.len(),
                bytes: f.iter().map(|e| e.size).sum(),
                roots: c
                    .roots
                    .iter()
                    .map(|r| r.to_string_lossy().into_owned())
                    .collect(),
            }
        })
        .collect()
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CleanResult {
    pub deleted: usize,
    pub freed: u64,
    pub skipped: usize,
}

/// Delete the current file list of each category. Files in use are skipped.
pub fn clean(ids: &[String]) -> CleanResult {
    let mut r = CleanResult::default();
    for c in categories()
        .iter()
        .filter(|c| ids.iter().any(|i| i == c.id))
    {
        for f in files(c) {
            match std::fs::remove_file(&f.path) {
                Ok(()) => {
                    r.deleted += 1;
                    r.freed += f.size;
                }
                Err(_) => r.skipped += 1,
            }
        }
    }
    r
}

pub fn find(id: &str) -> Option<Category> {
    categories().into_iter().find(|c| c.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_caches_of_all_browser_profiles() {
        let dir = std::env::temp_dir().join(format!("lathe-browser-{}", std::process::id()));
        for p in ["Default", "Profile 2", "Safe Browsing"] {
            std::fs::create_dir_all(dir.join(p)).unwrap();
        }
        let c = chromium_caches(&dir);
        assert_eq!(c.len(), 4);
        assert_eq!(c[0], dir.join("Default\\Cache\\Cache_Data"));
        assert_eq!(c[3], dir.join("Profile 2\\Code Cache"));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn deletes_only_matching_old_files() {
        let dir = std::env::temp_dir().join(format!("lathe-test-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        std::fs::write(dir.join("thumbcache_1.db"), b"abc").unwrap();
        std::fs::write(dir.join("sub").join("keep.txt"), b"x").unwrap();
        let cat = Category {
            id: "t",
            safe: true,
            min_age_hours: 0,
            roots: vec![dir.clone()],
            pattern: Some("thumbcache_"),
        };
        let f = files(&cat);
        assert_eq!(f.len(), 1);
        assert!(f[0].path.ends_with("thumbcache_1.db"));
        let aged = Category {
            min_age_hours: 1,
            ..cat
        };
        assert!(files(&aged).is_empty());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refuses_unsafe_roots() {
        let cat = |id| Category {
            id,
            safe: true,
            min_age_hours: 0,
            roots: vec![],
            pattern: None,
        };
        let user = PathBuf::from(std::env::var_os("USERPROFILE").unwrap());
        // Relative paths, as from an unset LOCALAPPDATA, and drive roots.
        assert!(!safe_root(&cat("crashDumps"), Path::new("CrashDumps")));
        assert!(!safe_root(&cat("userTemp"), Path::new("C:\\")));
        // TEMP pointed at the profile or another non-temp folder.
        assert!(!safe_root(&cat("userTemp"), &user));
        assert!(!safe_root(&cat("userTemp"), &user.join("Documents")));
        assert!(!safe_root(
            &cat("crashDumps"),
            &PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32")
        ));
        // Real temp locations stay allowed.
        assert!(safe_root(
            &cat("userTemp"),
            &user.join("AppData\\Local\\Temp")
        ));
        assert!(safe_root(&cat("userTemp"), Path::new("C:\\Temp")));
        assert!(safe_root(
            &cat("systemTemp"),
            Path::new("C:\\Windows\\Temp")
        ));
    }
}
