//! Curated winget app catalog and the pure helpers behind the app commands.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppEntry {
    pub id: String,
    pub name: String,
    pub category: String,
    pub desc: String,
}

pub fn load_apps() -> Vec<AppEntry> {
    serde_json::from_str(include_str!("../catalog/apps.json")).expect("catalog/apps.json is valid")
}

/// Catalog IDs (in catalog casing) found in `winget export` output.
pub fn installed_ids(export_json: &str, known: &[AppEntry]) -> Result<Vec<String>, String> {
    let v: serde_json::Value = serde_json::from_str(export_json)
        .map_err(|e| format!("could not read the winget export: {e}"))?;
    let have: std::collections::HashSet<String> = v["Sources"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|s| s["Packages"].as_array().into_iter().flatten())
        .filter_map(|p| p["PackageIdentifier"].as_str())
        .map(str::to_lowercase)
        .collect();
    Ok(known
        .iter()
        .filter(|a| have.contains(&a.id.to_lowercase()))
        .map(|a| a.id.clone())
        .collect())
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Update {
    pub id: String,
    pub from: String,
    pub to: String,
}

/// Known apps in the table `winget upgrade` prints. The headers are translated
/// and the names hold spaces, so a row is read from its ID: installed version,
/// available version, source.
pub fn updates(table: &str, known: &[AppEntry]) -> Vec<Update> {
    table
        .lines()
        .filter_map(|line| {
            let words: Vec<&str> = line.split_whitespace().collect();
            let (at, app) = words.iter().enumerate().find_map(|(i, w)| {
                let app = known.iter().find(|a| a.id.eq_ignore_ascii_case(w))?;
                Some((i, app))
            })?;
            let mut rest = &words[at + 1..];
            if rest.last() == Some(&"winget") {
                rest = &rest[..rest.len() - 1];
            }
            // The installed version can be two words, such as "< 1.2".
            let (to, from) = rest.split_last().filter(|(_, f)| !f.is_empty())?;
            Some(Update {
                id: app.id.clone(),
                from: from.join(" "),
                to: to.to_string(),
            })
        })
        .collect()
}

pub fn winget_args(action: &str, id: &str) -> Result<Vec<String>, String> {
    let (verb, agreements) = match action {
        "install" => ("install", true),
        "update" => ("upgrade", true),
        "uninstall" => ("uninstall", false),
        _ => return Err(format!("unknown app action: {action}")),
    };
    let mut a = vec![verb, "--id", id, "--exact", "--silent"];
    if agreements {
        a.extend(["--accept-package-agreements", "--accept-source-agreements"]);
    }
    a.push("--disable-interactivity");
    Ok(a.into_iter().map(String::from).collect())
}

/// winget's "no applicable upgrade found" exit code.
const NO_UPGRADE: i32 = 0x8A15002Bu32 as i32;

pub fn outcome(action: &str, code: i32) -> Result<&'static str, String> {
    match (action, code) {
        ("install", 0) => Ok("installed"),
        ("update", 0) => Ok("updated"),
        ("uninstall", 0) => Ok("uninstalled"),
        ("install" | "update", NO_UPGRADE) => Ok("already up to date"),
        _ => Err(format!("winget exit code {code:#x}")),
    }
}

/// Rejects the whole request if any id is not in the curated list (exact match).
pub(crate) fn validate(ids: &[String], known: &[AppEntry]) -> Result<(), String> {
    match ids.iter().find(|i| !known.iter().any(|a| &a.id == *i)) {
        Some(bad) => Err(format!("Not in the app list: {bad}")),
        None => Ok(()),
    }
}

/// Runs `cmd` with its output sent to `out`, never a pipe that could fill; kills it and returns
/// `ErrorKind::TimedOut` once `limit` passes.
pub(crate) fn run_with_deadline(
    cmd: &mut std::process::Command,
    limit: std::time::Duration,
    out: std::process::Stdio,
) -> std::io::Result<i32> {
    use std::process::Stdio;
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(out)
        .stderr(Stdio::null())
        .spawn()?;
    let start = std::time::Instant::now();
    loop {
        if let Some(st) = child.try_wait()? {
            return Ok(st.code().unwrap_or(-1));
        }
        if start.elapsed() >= limit {
            let _ = child.kill();
            let _ = child.wait();
            return Err(std::io::ErrorKind::TimedOut.into());
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Stdio;

    fn entry(id: &str) -> AppEntry {
        AppEntry {
            id: id.into(),
            name: id.into(),
            category: "browsers".into(),
            desc: String::new(),
        }
    }

    #[test]
    fn reads_the_upgrade_table() {
        let known = [
            "7zip.7zip",
            "Git.Git",
            "OBSProject.OBSStudio",
            "Valve.Steam",
        ]
        .map(entry);
        let up = |id: &str, from: &str, to: &str| Update {
            id: id.into(),
            from: from.into(),
            to: to.into(),
        };
        let table = "\r   - \r\
Name                      ID                   Version    Verf\u{fc}gbar Quelle\r\n\
-------------------------------------------------------------------\r\n\
7-Zip 26.06 (x64 edition) 7zip.7zip            26.06.00.0 26.07     winget\r\n\
OBS Studio                OBSProject.OBSStudio < 33.0.3   33.1.0\r\n\
Deno                      DenoLand.Deno        2.9.9      2.9.10    winget\r\n\
Git                       Git.Git              2.50\r\n\
4 Aktualisierungen verf\u{fc}gbar.\r\n";
        assert_eq!(
            updates(table, &known),
            [
                up("7zip.7zip", "26.06.00.0", "26.07"),
                up("OBSProject.OBSStudio", "< 33.0.3", "33.1.0")
            ]
        );
    }

    #[test]
    fn catalog_ids_are_safe_and_unique() {
        let apps = load_apps();
        assert!(apps.len() >= 30);
        let cats = [
            "browsers",
            "chat",
            "gaming",
            "media",
            "development",
            "utilities",
        ];
        let mut seen = std::collections::HashSet::new();
        for a in &apps {
            let mut c = a.id.chars();
            assert!(
                c.next().is_some_and(|f| f.is_ascii_alphanumeric()),
                "{}",
                a.id
            );
            assert!(
                c.all(|ch| ch.is_ascii_alphanumeric() || ".+_-".contains(ch)),
                "{}",
                a.id
            );
            assert!(seen.insert(a.id.to_lowercase()), "duplicate {}", a.id);
            assert!(cats.contains(&a.category.as_str()), "{}", a.category);
        }
    }

    #[test]
    fn parses_winget_export() {
        let json = r#"{"Sources":[{"Packages":[{"PackageIdentifier":"mozilla.firefox"},{"PackageIdentifier":"Other.App"}]}]}"#;
        let known = [entry("Mozilla.Firefox"), entry("Git.Git")];
        assert_eq!(
            installed_ids(json, &known).unwrap(),
            vec!["Mozilla.Firefox"]
        );
        assert!(installed_ids("not json", &known).is_err());
    }

    #[test]
    fn rejects_unknown_ids() {
        let known = [entry("Mozilla.Firefox")];
        assert!(validate(&["Mozilla.Firefox".into()], &known).is_ok());
        assert!(validate(&["Foo.Bar".into()], &known).is_err());
        assert!(validate(&["Mozilla.Firefox & calc".into()], &known).is_err());
    }

    #[test]
    fn app_exit_codes() {
        assert_eq!(outcome("install", 0), Ok("installed"));
        assert_eq!(outcome("uninstall", 0), Ok("uninstalled"));
        assert_eq!(
            outcome("update", 0x8A15002Bu32 as i32),
            Ok("already up to date")
        );
        assert!(outcome("install", 1).unwrap_err().contains("0x1"));
        assert!(outcome("uninstall", 0x8A15002Bu32 as i32).is_err());
    }

    #[test]
    fn winget_args_shapes() {
        let a = winget_args("install", "Git.Git").unwrap();
        assert_eq!(&a[..4], ["install", "--id", "Git.Git", "--exact"]);
        assert!(a.contains(&"--silent".to_string()));
        assert_eq!(winget_args("update", "Git.Git").unwrap()[0], "upgrade");
        assert!(winget_args("uninstall", "Git.Git")
            .unwrap()
            .iter()
            .all(|s| s != "--accept-package-agreements"));
        assert!(winget_args("explode", "Git.Git").is_err());
    }

    #[test]
    fn deadline_returns_code_and_kills_on_timeout() {
        use std::process::Command;
        use std::time::Duration;
        let mut ok = Command::new("cmd");
        ok.args(["/C", "exit 3"]);
        assert_eq!(
            run_with_deadline(&mut ok, Duration::from_secs(10), Stdio::null()).unwrap(),
            3
        );
        let mut slow = Command::new("ping");
        slow.args(["-n", "10", "127.0.0.1"]);
        let e =
            run_with_deadline(&mut slow, Duration::from_millis(200), Stdio::null()).unwrap_err();
        assert_eq!(e.kind(), std::io::ErrorKind::TimedOut);
    }
}
