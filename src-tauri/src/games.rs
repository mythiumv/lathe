//! Game sessions: turns a profile on while a linked game runs, then puts back
//! exactly what it changed.

use crate::commands::batch_id;
use crate::engine::{self, Action, Platform, Reboot, Risk, Tweak, TweakState};
use crate::profiles;
use crate::store::Store;
use crate::sys::SystemOps;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// What a running game changed. Kept in settings, so a crash cannot lose it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub game: String,
    pub profile: String,
    /// The active profile when the game started.
    before: Option<String>,
    ids: Vec<String>,
    /// Tweaks Lathe had on that one of `ids` took over from, such as a power plan.
    replaced: Vec<String>,
}

/// Checks a game must be missing for before it counts as closed, because
/// launchers and anti-cheat restart the game's process.
const MISSES: u8 = 2;

/// True for tweaks that can be switched while a game starts: they work at once,
/// run quickly and can be put back exactly.
pub fn live(t: &Tweak, p: &Platform) -> bool {
    t.reboot == Reboot::None
        && t.risk != Risk::Dangerous
        && t.os_ok(p)
        && t.hw_ok(p)
        && !["debloat", "cleanup", "security", "startup"].contains(&t.category.as_str())
        && t.actions.iter().all(|a| match a {
            Action::Reg { .. } | Action::Service { .. } | Action::Task { .. } => true,
            // Other powercfg tweaks edit the active plan, which the game may replace.
            Action::Cmd { .. } => t.group.as_deref() == Some("powerPlan"),
            // A game reads driver settings when it starts, which is too early for this.
            Action::Appx { .. } | Action::Driver { .. } => false,
        })
}

/// True when any profile is linked to a game.
pub fn linked(settings: &Value) -> bool {
    profiles::list(settings).iter().any(|p| !p.games.is_empty())
}

pub fn session(settings: &Value) -> Option<Session> {
    serde_json::from_value(settings.get("gameSession")?.clone()).ok()
}

/// File names of the running programs. A snapshot holds only names, so no game
/// process is ever opened: anti-cheat software watches for that.
pub fn running() -> Vec<String> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    let mut names = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return names;
        };
        let mut e = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut more = Process32FirstW(snap, &mut e).is_ok();
        while more {
            let len = e.szExeFile.iter().position(|c| *c == 0);
            let name = &e.szExeFile[..len.unwrap_or(e.szExeFile.len())];
            names.push(String::from_utf16_lossy(name));
            more = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    names
}

/// One check. `misses` counts the checks in a row without the session's game.
/// Returns true when tweaks were switched.
pub fn tick(
    ops: &dyn SystemOps,
    cat: &[Tweak],
    store: &Store,
    p: &Platform,
    running: &[String],
    misses: &mut u8,
) -> bool {
    // An empty list means the snapshot failed, not that everything closed.
    if running.is_empty() {
        return false;
    }
    let runs = |game: &str| running.iter().any(|r| r.eq_ignore_ascii_case(game));
    let settings = store.settings();
    if let Some(s) = session(&settings) {
        *misses = if runs(&s.game) { 0 } else { *misses + 1 };
        if *misses < MISSES {
            return false;
        }
        *misses = 0;
        end(ops, cat, store);
        return true;
    }
    if store.setting_bool("dryRun") {
        return false;
    }
    let found = profiles::list(&settings).into_iter().find_map(|x| {
        let game = x.games.iter().find(|g| runs(g))?.clone();
        Some((x, game))
    });
    let Some((profile, game)) = found else {
        return false;
    };
    begin(ops, cat, store, p, &profile, game);
    true
}

fn begin(
    ops: &dyn SystemOps,
    cat: &[Tweak],
    store: &Store,
    p: &Platform,
    profile: &profiles::Profile,
    game: String,
) {
    // A recorded tweak was applied before the game. If it is off, Windows reset
    // it, and re-applying it is Guard's decision.
    let mut picks: Vec<&Tweak> = cat
        .iter()
        .filter(|t| profile.ids.contains(&t.id) && live(t, p) && store.record(&t.id).is_none())
        .collect();
    ops.refresh();
    ops.prefetch(&engine::detect_scripts(picks.iter().copied()));
    picks.retain(|t| {
        matches!(
            engine::detect(ops, t, false),
            TweakState::NotApplied | TweakState::Partial
        )
    });
    let all = picks.clone();
    picks.retain(|t| {
        t.group.is_none()
            || all
                .iter()
                .find(|o| o.group == t.group)
                .is_some_and(|o| o.id == t.id)
    });
    let replaced = cat
        .iter()
        .filter(|o| o.group.is_some() && store.record(&o.id).is_some())
        .filter(|o| picks.iter().any(|t| t.group == o.group))
        .map(|o| o.id.clone())
        .collect();
    let s = Session {
        game,
        profile: profile.id.clone(),
        before: profiles::active(&store.settings()).map(String::from),
        ids: picks.iter().map(|t| t.id.clone()).collect(),
        replaced,
    };
    // Saved before the first change, so the next start can undo a session that
    // a crash cut short.
    store.patch_settings(json!({ "gameSession": s }));
    let batch = batch_id();
    for t in picks {
        match store.apply_in_group(ops, cat, t) {
            Ok(()) => store.log_batch(
                &batch,
                "apply",
                &t.id,
                &format!("applied while {} runs", s.game),
            ),
            Err(e) => store.log_batch(&batch, "error", &t.id, &format!("apply failed: {e}")),
        }
    }
}

/// Put back what the session changed. Does nothing without a session.
pub fn end(ops: &dyn SystemOps, cat: &[Tweak], store: &Store) {
    let settings = store.settings();
    let Some(s) = session(&settings) else {
        return;
    };
    // The user switched profile during the game: what the new one has stays on.
    let now = profiles::active(&settings);
    let keep = match now {
        Some(id) if now != s.before.as_deref() => profiles::find(&settings, id)
            .map(|p| p.ids)
            .unwrap_or_default(),
        _ => vec![],
    };
    let batch = batch_id();
    let mut groups = Vec::new();
    for t in cat.iter().filter(|t| s.ids.contains(&t.id)) {
        // Without a record the change never happened or was undone by hand, and
        // a revert would write Windows defaults over the user's own value.
        if keep.contains(&t.id) || store.record(&t.id).is_none() {
            continue;
        }
        match store.revert_tweak(ops, cat, t) {
            Ok(_) => {
                groups.extend(t.group.clone());
                store.log_batch(&batch, "revert", &t.id, &format!("{} closed", s.game));
            }
            Err(e) => store.log_batch(&batch, "error", &t.id, &format!("revert failed: {e}")),
        }
    }
    for t in cat.iter().filter(|t| s.replaced.contains(&t.id)) {
        if !t.group.as_ref().is_some_and(|g| groups.contains(g)) {
            continue;
        }
        match store.apply_in_group(ops, cat, t) {
            Ok(()) => store.log_batch(&batch, "apply", &t.id, &format!("{} closed", s.game)),
            Err(e) => store.log_batch(&batch, "error", &t.id, &format!("apply failed: {e}")),
        }
    }
    store.patch_settings(json!({ "gameSession": null }));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiles::tests::{is_on, store, tweak, P};
    use crate::sys::{mock::MockOps, RegValue};

    fn setup() -> (Vec<Tweak>, MockOps, Store) {
        let plan = |id: &str, v: u32| {
            tweak(
                id,
                json!({ "group": "powerPlan", "actions": [{ "type": "reg", "path": P, "name": "plan", "set": { "kind": "dword", "value": v } }] }),
            )
        };
        let cat = vec![
            tweak("a", json!({})),
            tweak("b", json!({})),
            tweak("boot", json!({ "reboot": "reboot" })),
            plan("fast", 2),
            plan("calm", 3),
        ];
        let s = store(json!({ "profiles": [
            { "id": "g", "name": "Gaming", "ids": ["a", "b", "boot", "fast"], "games": ["Game.exe"] },
            { "id": "w", "name": "Work", "ids": ["a"] },
        ] }));
        let ops = MockOps::new()
            .with_value(P, "a", RegValue::Dword(7))
            .with_value(P, "plan", RegValue::Dword(9));
        (cat, ops, s)
    }

    fn step(c: &[Tweak], o: &MockOps, s: &Store, names: &[&str], misses: &mut u8) -> bool {
        let names: Vec<String> = names.iter().map(|n| n.to_string()).collect();
        tick(o, c, s, &Platform::default(), &names, misses)
    }

    fn value(ops: &MockOps, name: &str) -> Option<RegValue> {
        ops.reg_get(P, name).unwrap()
    }

    #[test]
    fn a_game_turns_its_profile_on_and_off() {
        let (c, o, s) = setup();
        let mut m = 0;
        assert!(!step(&c, &o, &s, &["explorer.exe"], &mut m));
        assert!(step(&c, &o, &s, &["GAME.EXE"], &mut m));
        assert!(is_on(&o, "a") && is_on(&o, "b") && !is_on(&o, "boot"));
        assert!(!step(&c, &o, &s, &["game.exe"], &mut m));
        // One missed check is a process restart, two mean the game closed.
        assert!(!step(&c, &o, &s, &["explorer.exe"], &mut m));
        assert!(!step(&c, &o, &s, &["game.exe"], &mut m));
        assert!(!step(&c, &o, &s, &["explorer.exe"], &mut m));
        assert!(is_on(&o, "a"));
        // A failed snapshot says nothing about the game.
        assert!(!step(&c, &o, &s, &[], &mut m));
        assert!(step(&c, &o, &s, &["explorer.exe"], &mut m));
        assert_eq!(value(&o, "a"), Some(RegValue::Dword(7)));
        assert_eq!(value(&o, "b"), None);
        assert_eq!(value(&o, "plan"), Some(RegValue::Dword(9)));
        assert!(s.applied_ids().is_empty() && session(&s.settings()).is_none());
    }

    #[test]
    fn a_crash_during_the_game_is_undone_at_the_next_start() {
        let (c, o, s) = setup();
        step(&c, &o, &s, &["game.exe"], &mut 0);
        let again = Store::open(s.dir.clone(), false);
        let mut m = 0;
        step(&c, &o, &again, &["explorer.exe"], &mut m);
        step(&c, &o, &again, &["explorer.exe"], &mut m);
        assert_eq!(value(&o, "a"), Some(RegValue::Dword(7)));
        assert!(again.applied_ids().is_empty());
    }

    #[test]
    fn leaves_alone_what_was_on_before_or_reverted_by_hand() {
        let (c, o, s) = setup();
        s.apply_tweak(&o, &c[1]).unwrap();
        step(&c, &o, &s, &["game.exe"], &mut 0);
        s.revert_tweak(&o, &c, &c[0]).unwrap();
        end(&o, &c, &s);
        assert!(is_on(&o, "b"));
        assert_eq!(value(&o, "a"), Some(RegValue::Dword(7)));
    }

    #[test]
    fn brings_back_the_power_plan_the_game_replaced() {
        let (c, o, s) = setup();
        s.apply_in_group(&o, &c, &c[4]).unwrap();
        step(&c, &o, &s, &["game.exe"], &mut 0);
        assert_eq!(value(&o, "plan"), Some(RegValue::Dword(2)));
        end(&o, &c, &s);
        assert_eq!(value(&o, "plan"), Some(RegValue::Dword(3)));
        assert_eq!(s.applied_ids(), ["calm"]);
        s.revert_tweak(&o, &c, &c[4]).unwrap();
        assert_eq!(value(&o, "plan"), Some(RegValue::Dword(9)));
    }

    #[test]
    fn keeps_the_tweaks_of_a_profile_chosen_during_the_game() {
        let (c, o, s) = setup();
        step(&c, &o, &s, &["game.exe"], &mut 0);
        s.patch_settings(json!({ "activeProfile": "w" }));
        end(&o, &c, &s);
        assert!(is_on(&o, "a") && !is_on(&o, "b"));
    }

    #[test]
    fn dry_run_switches_nothing() {
        let (c, o, s) = setup();
        s.patch_settings(json!({ "dryRun": true }));
        assert!(!step(&c, &o, &s, &["game.exe"], &mut 0));
        assert!(!is_on(&o, "a"));
    }

    #[test]
    fn finds_running_programs_without_opening_them() {
        let me = std::env::current_exe().unwrap();
        let me = me.file_name().unwrap().to_string_lossy().into_owned();
        assert!(running().contains(&me));
    }

    #[test]
    fn live_tweaks_in_the_real_catalog() {
        let p = Platform {
            build: 26100,
            ..Default::default()
        };
        let cat = engine::load_catalog();
        let ok = |id: &str| live(cat.iter().find(|t| t.id == id).unwrap(), &p);
        assert!(ok("gaming.game_mode") && ok("power.ultimate_plan") && ok("gaming.game_dvr"));
        for id in [
            "gaming.hags",
            "power.hibernate_off",
            "debloat.onedrive_uninstall",
            "danger.defender_realtime",
        ] {
            assert!(!ok(id), "{id}");
        }
    }
}
