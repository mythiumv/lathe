//! What changed while Windows updated: compares the state of every tweak with a
//! snapshot from the previous Windows build.

use crate::engine::TweakState;
use crate::store::Store;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{BTreeMap, HashMap, HashSet};

#[derive(Debug, Serialize, Deserialize)]
pub struct Snapshot {
    build: String,
    at: DateTime<Utc>,
    states: BTreeMap<String, TweakState>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Change {
    pub id: String,
    /// True when the tweak was on before the update.
    pub was: bool,
}

/// Keep `states` as the new snapshot. When Windows was updated since the last
/// one, the differences are saved as `updateReport` in the settings.
pub fn observe(store: &Store, build: &str, states: &HashMap<String, TweakState>) {
    let old: Option<Snapshot> = store.read_snapshot();
    if let Some(old) = old.filter(|o| o.build != build) {
        let changes = diff(&old, states, &touched(store, old.at));
        store.log(
            "update",
            "Windows",
            &format!(
                "updated from {} to {build}: {} settings differ",
                old.build,
                changes.len()
            ),
        );
        store.patch_settings(json!({ "updateReport": {
            "from": old.build, "to": build, "changes": changes
        } }));
    }
    let now = Snapshot {
        build: build.into(),
        at: Utc::now(),
        states: states.iter().map(|(k, v)| (k.clone(), *v)).collect(),
    };
    if let Err(e) = store.write_snapshot(&now) {
        store.log("error", "snapshot", &e.to_string());
    }
}

/// Tweaks Lathe itself applied or reverted after `since`.
fn touched(store: &Store, since: DateTime<Utc>) -> HashSet<String> {
    store
        .activity(usize::MAX)
        .iter()
        .filter(|e| matches!(e["kind"].as_str(), Some("apply" | "revert")))
        .filter(|e| {
            let ts = e["ts"].as_str().unwrap_or_default();
            DateTime::parse_from_rfc3339(ts).is_ok_and(|t| t > since)
        })
        .filter_map(|e| e["target"].as_str().map(String::from))
        .collect()
}

/// Only clear cases: a tweak that was partly on, or could not be read, says nothing.
fn diff(
    old: &Snapshot,
    now: &HashMap<String, TweakState>,
    touched: &HashSet<String>,
) -> Vec<Change> {
    use TweakState::{Applied, NotApplied, Partial};
    old.states
        .iter()
        .filter(|(id, _)| !touched.contains(*id))
        .filter_map(|(id, was)| {
            let was = match (was, now.get(id)?) {
                (Applied, NotApplied | Partial) => true,
                (NotApplied, Applied | Partial) => false,
                _ => return None,
            };
            Some(Change {
                id: id.clone(),
                was,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiles::tests::store;
    use TweakState::*;

    fn states(list: &[(&str, TweakState)]) -> HashMap<String, TweakState> {
        list.iter().map(|(k, v)| (k.to_string(), *v)).collect()
    }

    fn report(s: &Store) -> serde_json::Value {
        s.settings()
            .get("updateReport")
            .cloned()
            .unwrap_or_default()
    }

    #[test]
    fn an_update_reports_what_differs() {
        let s = store(json!({}));
        let before = [
            ("off", Applied),
            ("half", Applied),
            ("on", NotApplied),
            ("same", Applied),
            ("unclear", Applied),
            ("partly", Partial),
            ("mine", Applied),
        ];
        observe(&s, "26100.1", &states(&before));
        s.log("revert", "mine", "reverted");
        let after = [
            ("off", NotApplied),
            ("half", Partial),
            ("on", Applied),
            ("same", Applied),
            ("unclear", Unknown),
            ("partly", Applied),
            ("mine", NotApplied),
            ("new", Applied),
        ];
        observe(&s, "26100.2", &states(&after));
        assert_eq!(
            report(&s),
            json!({ "from": "26100.1", "to": "26100.2", "changes": [
                { "id": "half", "was": true }, { "id": "off", "was": true }, { "id": "on", "was": false }
            ] })
        );
    }

    #[test]
    fn changes_without_an_update_are_not_reported() {
        let s = store(json!({}));
        observe(&s, "1.1", &states(&[("a", Applied)]));
        observe(&s, "1.1", &states(&[("a", NotApplied)]));
        assert!(report(&s).is_null());
        // The snapshot moved on, so the next update does not report it either.
        observe(&s, "1.2", &states(&[("a", NotApplied)]));
        assert_eq!(report(&s)["changes"], json!([]));
    }
}
