# Lathe Guard + App Installer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Lathe 0.2.0 with Lathe Guard (a tray process that re-checks and re-applies tweaks Windows reset) and an app installer (curated winget list with batch install, update and uninstall, usable from profiles).

**Architecture:** Guard logic is a pure Rust function `guard::check` over `SystemOps` + `Store`, so it runs the same from the tray timer, a "Check now" command and tests with `MockOps`. Guard mode is the normal app started as `lathe.exe --tray` by an elevated logon scheduled task (an elevated app cannot autostart from the Run key). Apps are a curated JSON list shipped with the catalog; Rust validates every requested ID against it and calls `winget.exe` with argument vectors (never a shell string).

**Tech Stack:** Tauri 2 (`tray-icon` feature, `tauri-plugin-single-instance`), Rust, React 19 + TypeScript, vitest, winget.

**Spec:** No separate spec. The decisions below were made with the user on 2026-12-20 (also in memory note `lathe-next-major-release`). Read the `Decisions` section as the spec.

## Decisions (the spec)

- Guard: tray icon; keeps running after the window closes when Guard is on; starts at sign-in; checks at start (after 2 minutes) and every 6 hours; tray menu Open Lathe / Check now / Quit.
- A "reset" tweak = has a record in `store.changes()` AND `engine::detect(..., recorded = true)` returns `NotApplied`. This is exactly the Home health card's rule.
- Mode setting: `"auto"` re-applies reset tweaks; `"ask"` only notifies. Danger Zone tweaks are never re-applied automatically, in either mode; they are reported.
- Every Guard re-apply is logged with `store.log_batch(batch, "apply", id, "reapplied by Guard")` so it appears in Activity > History and can be rolled back.
- A Windows toast after a check that found something: auto → "Lathe Guard re-applied N changes"; ask → "Something undid N of your changes. Open Lathe to apply them again." If the OS build/UBR changed since the last check, the body starts with "After a Windows update: ".
- Apps: curated list by category (browsers, chat, gaming, media, development, utilities); actions install / update / uninstall in one batch with progress; installed apps shown; clear message when winget is missing.
- Profiles can hold apps: saving a profile can include the curated apps installed now; switching to a profile installs the missing ones. Switching never uninstalls apps.
- Version 0.2.0 (the user may still pick 1.0.0; changing it is one task step).

## Global Constraints

- Work on branch `release-0.2` in `C:\Users\user\projects\lathe`. Commit after every task. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- The user is away. Never install, update or uninstall real apps, never register scheduled tasks, never change Windows settings on this PC. Read-only winget calls (`winget show`, `winget export`) are allowed.
- The app requires elevation; nothing can launch it unattended (UAC). Verify UI in the browser preview (`npx vite --port 5199`, mock backend `src/lib/mock.ts`) with the scripted Edge in `C:/Users/user/AppData/Local/Temp/claude/s/522404969803/scratchpad/shots` (playwright-core installed there). Stop every process you start.
- Rust checks: `cd src-tauri; $env:LATHE_NO_ELEVATE=1; CARGO_TARGET_DIR=target-test`: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`. Front end: `npx tsc --noEmit`, `npx vitest run`, `npx vite build`.
- English only. Every user-facing string goes in `src/locales/en/ui.json` (keys `guard.*`, `apps.*`).
- Do not push tags. Merging `release-0.2` into `main` and pushing is pre-authorized only at the end (Task 8). Tagging waits for the user's smoke test.
- After count or feature changes keep README, docs site (`site/`), banner and repo description consistent (memory note `lathe-docs-site`).

## Review Focus

1. **Second launch while the tray runs** → must focus the existing window, not start a second elevated process that fights over the store. (Task 3: single-instance plugin; manual smoke-test item.)
2. **Reset Danger Zone tweak in auto mode** → reported, never re-applied. (Task 1 test `guard_never_reapplies_dangerous`.)
3. **Tweak whose OS support no longer holds** (Windows upgraded past `maxBuild`) → not counted as reset. (Task 1 test `guard_skips_os_incompatible`.)
4. **Installer that refuses to run elevated or exits non-zero** (Spotify-style user-scope installers) → that app is reported failed with winget's exit code; the batch continues. (Task 5 test `app_exit_codes`; KNOWN_LIMITATIONS line in Task 8.)
5. **Requested app ID not in the curated list or containing shell characters** → rejected before winget runs. (Task 5 test `rejects_unknown_ids`.)

---

### Task 1: Guard check logic (Rust)

**Files:**
- Create: `src-tauri/src/guard.rs`
- Modify: `src-tauri/src/lib.rs` (add `mod guard;`), `src-tauri/src/cli.rs` (make `toast` `pub(crate)`)

**Interfaces:**
- Produces:
  ```rust
  pub struct GuardReport { pub reset: Vec<String>, pub reapplied: Vec<String>, pub failed: Vec<(String, String)>, pub skipped_danger: Vec<String>, pub os_changed: bool }   // derive Serialize, camelCase, Default
  pub fn find_reset(ops: &dyn SystemOps, cat: &[Tweak], store: &Store, p: &Platform) -> Vec<String>
  pub fn check(ops: &dyn SystemOps, cat: &[Tweak], store: &Store, p: &Platform, auto: bool) -> GuardReport
  pub fn notify(ops: &dyn SystemOps, r: &GuardReport, auto: bool)   // no-op when r.reset is empty
  ```
- `check`: `find_reset`; if `auto`, re-apply each non-dangerous reset tweak with `store.apply_tweak` under one batch id (reuse `commands::batch_id`, make it `pub(crate)`), logging per the Decisions; dangerous ones go to `skipped_danger`. `os_changed` compares `format!("{}.{}", build, ubr)` with setting `guardLastBuild`, then saves the new value with `store.patch_settings`.

- [ ] **Step 1: Write failing tests in `guard.rs` `mod tests`** (build tweaks like `engine/tests.rs` `fn tweak`, a `Store` in a temp dir like `store.rs` `trims_log_to_newest_lines`):
  - `guard_finds_reset_tweak`: tweak applied via `store.apply_tweak` on `MockOps`, then the mock value set back → `find_reset == vec![id]`.
  - `guard_ignores_unrecorded`: tweak never applied through Lathe and not applied → `find_reset` empty.
  - `guard_reapplies_in_auto_mode`: after `check(.., auto=true)`, `reapplied == vec![id]`, detect is `Applied`, and `store.activity(10)` has an entry with `"batch"` and message `"reapplied by Guard"`.
  - `guard_ask_mode_changes_nothing`: `check(.., false)` → `reset` has id, `reapplied` empty, value unchanged.
  - `guard_never_reapplies_dangerous`: risk `Dangerous` → `skipped_danger == vec![id]`, value unchanged, in both modes.
  - `guard_skips_os_incompatible`: tweak with `os.max_build` below the platform build → not in `reset`.
- [ ] **Step 2:** Run `cargo test guard` → FAIL (module missing).
- [ ] **Step 3:** Implement the interface above.
- [ ] **Step 4:** Run `cargo test guard` → 6 pass; full `cargo test`, `clippy -D warnings`, `fmt --check` clean.
- [ ] **Step 5:** Commit `Guard: detect and re-apply tweaks Windows reset`.

### Task 2: Guard commands, scheduled logon task, settings

**Files:**
- Modify: `src-tauri/src/commands.rs`, `src-tauri/src/cli.rs`, `src-tauri/src/lib.rs` (register commands), `src/lib/api.ts`, `src/lib/types.ts`, `src/lib/mock.ts`, `src/lib/store.ts`

**Interfaces:**
- Consumes: Task 1 `guard::check`, `guard::notify`.
- Produces:
  - Rust `#[tauri::command] guard_check(app) -> R<GuardReport>` (holds `app.busy`, reads mode from setting `guard.mode`, calls `check` then `notify`).
  - Rust `#[tauri::command] guard_set(handle: AppHandle, app: State<'_, App>, enabled: bool, mode: String) -> R<()>` (Task 3 adds the `ensure_tray(&handle)` call): validates mode ∈ {"auto","ask"}; calls `cli::guard_task(enabled)`; saves `{"guard": {"enabled", "mode"}}`; logs kind `"schedule"`, target `cli::GUARD_TASK`.
  - Rust `pub const GUARD_TASK: &str = "Lathe Guard"`; `pub fn guard_task(enabled: bool) -> Result<(), String>`: same shape as `cli::schedule`, args `/Create /F /TN "Lathe Guard" /TR "\"<exe>\" --tray" /SC ONLOGON /RL HIGHEST` or `/Delete /F /TN`.
  - TS `Settings.guard: { enabled: boolean; mode: "auto" | "ask" }`, default `{ enabled: false, mode: "ask" }`.
  - TS `api.guardCheck(): Promise<GuardReport>`, `api.guardSet(enabled, mode): Promise<void>`; `GuardReport` type mirrors Rust (camelCase).
  - Mock: `guard_check` returns the reset list from the existing mock `recorded` minus `applied`, re-applies in auto mode; `guard_set` stores the setting.

- [ ] **Step 1:** Write failing Rust test `guard_task_args` in `cli.rs` tests: extract the arg building into `fn guard_task_args(exe: &Path, enabled: bool) -> Vec<String>` and assert it contains `"ONLOGON"`, `"HIGHEST"`, and a `/TR` value ending in `--tray`; disabled → starts with `"/Delete"`.
- [ ] **Step 2:** `cargo test guard_task_args` → FAIL.
- [ ] **Step 3:** Implement the Rust commands and register them; add the TS types, api and mock entries.
- [ ] **Step 4:** `cargo test`, clippy, fmt, `npx tsc --noEmit`, `npx vitest run` → all pass.
- [ ] **Step 5:** Commit `Guard: check and logon-task commands`.

### Task 3: Tray mode, close-to-tray, single instance, periodic check

**Files:**
- Modify: `src-tauri/Cargo.toml` (`tauri` features `["tray-icon"]`; add `tauri-plugin-single-instance = "2"`), `src-tauri/src/lib.rs`, `src-tauri/src/cli.rs` (help text lists `--tray`)

**Interfaces:**
- Consumes: Task 1 `guard::check`/`notify`, setting `guard`.
- Behavior to implement in `lib.rs`:
  - `--tray` in args → start with the main window hidden (`get_webview_window("main").hide()` in `setup`).
  - Single instance plugin registered first; its callback shows, unminimizes and focuses `main`.
  - Tray (only when setting `guard.enabled` or `--tray`): icon `app.default_window_icon()`, tooltip `"Lathe Guard"`, menu ids `open` / `check` / `quit` with labels "Open Lathe", "Check now", "Quit Lathe". Left click = open. `check` runs the same path as `guard_check`. `quit` → `app.exit(0)`.
  - `WindowEvent::CloseRequested` on `main` while `guard.enabled` → `api.prevent_close()` and `window.hide()`.
  - When Guard is enabled at startup: spawn a tokio task: sleep 120 s, check, then every 6 h check. Each check takes `app.busy` and skips when a batch is running.
  - Turning Guard on in Settings while the app runs creates the tray immediately (expose `fn ensure_tray(app: &AppHandle)` and call it from `guard_set` when enabled).

- [ ] **Step 1:** `cargo build` with the new feature and plugin (CARGO_TARGET_DIR=target-test) → compiles.
- [ ] **Step 2:** Implement the behavior above.
- [ ] **Step 3:** `cargo clippy --all-targets -- -D warnings`, `cargo test`, `cargo fmt --check` → clean. (The tray cannot be run unattended; it is item 1 of the smoke test in Task 8.)
- [ ] **Step 4:** Commit `Guard: tray mode, close to tray, single instance`.

### Task 4: Guard UI in Settings

**Files:**
- Modify: `src/pages/Settings.tsx`, `src/locales/en/ui.json`, `CHANGELOG.md` (Unreleased > Added)

**Interfaces:**
- Consumes: `api.guardSet`, `api.guardCheck`, `Settings.guard`, `refreshStates()` from `src/lib/store.ts`.
- UI: new panel "Lathe Guard" above "Scheduled maintenance", same structure as that panel: lead text; `Switch` "Keep Lathe Guard running" (calls `guardSet`, on error toast and keep old value); `Segmented` mode "Re-apply automatically" / "Ask first"; button "Check now" → toast `guard.result.none` / `guard.result.auto_*` / `guard.result.ask_*` (plural forms), then reload states.
- Copy (exact): lead "Windows Update sometimes resets settings. Guard runs in the tray, starts when you sign in, and checks your changes after start-up and every 6 hours. Danger Zone tweaks are never re-applied automatically."; `guard.result.none` "Everything Lathe changed is still in place."

- [ ] **Step 1:** Add a vitest `guardMessage(report, mode)` test in `src/lib/guard.test.ts` for the three result cases (create `src/lib/guard.ts` exporting `guardMessage(r: GuardReport, mode: "auto"|"ask"): { key: string; count: number }`).
- [ ] **Step 2:** `npx vitest run src/lib/guard.test.ts` → FAIL.
- [ ] **Step 3:** Implement `guard.ts` and the panel.
- [ ] **Step 4:** tsc, vitest pass; screenshot Settings in the preview (port 5199) and check the panel renders and "Check now" toasts with the mock.
- [ ] **Step 5:** Commit `Guard: Settings panel`.

### Task 5: App catalog and winget backend (Rust)

**Files:**
- Create: `src-tauri/catalog/apps.json`, `src-tauri/src/apps.rs`, `scripts/verify-apps.mjs`
- Modify: `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`

**Interfaces:**
- Produces:
  ```rust
  pub struct AppEntry { pub id: String, pub name: String, pub category: String, pub desc: String }   // Serialize + Deserialize
  pub fn load_apps() -> Vec<AppEntry>                                   // include_str!("../catalog/apps.json")
  pub fn installed_ids(export_json: &str, known: &[AppEntry]) -> Vec<String>   // case-insensitive match on Sources[].Packages[].PackageIdentifier, returns catalog casing
  pub fn winget_args(action: &str, id: &str) -> Result<Vec<String>, String>
  pub fn outcome(action: &str, code: i32) -> Result<&'static str, String>
  ```
  - `winget_args`: install → `install --id <id> --exact --silent --accept-package-agreements --accept-source-agreements --disable-interactivity`; update → `upgrade` with the same flags; uninstall → `uninstall --id <id> --exact --silent --disable-interactivity`; any other action → Err.
  - `outcome`: 0 → Ok("installed"/"updated"/"uninstalled"); `0x8A15002B` as i32 (no applicable upgrade) for install/update → Ok("already up to date"); anything else → Err(format!("winget exit code {code:#x}")).
  - Commands: `list_apps() -> Vec<AppEntry>`; `apps_installed(app) -> R<Vec<String>>` (runs `winget export -o <temp file> --accept-source-agreements --disable-interactivity`, no window, deletes the file; winget missing → Err("winget is not installed. Install App Installer from the Microsoft Store.")); `apps_run(app, action: String, ids: Vec<String>, on_progress: Channel<Progress>) -> R<BatchResult>`: holds `app.busy`, rejects the whole call if any id is not in `load_apps()`, runs winget per id with `creation_flags(0x0800_0000)`, sends progress, logs `store.log_batch(batch, "app", id, msg)`, collects failures into `BatchResult.failed`.
- `apps.json`: about 36 entries across the six categories. Use well-known IDs (for example `Mozilla.Firefox`, `Google.Chrome`, `Brave.Brave`, `Discord.Discord`, `Valve.Steam`, `EpicGames.EpicGamesLauncher`, `VideoLAN.VLC`, `7zip.7zip`, `Microsoft.VisualStudioCode`, `Git.Git`, `Notepad++.Notepad++`, `OBSProject.OBSStudio`, `Spotify.Spotify`, `Microsoft.PowerToys`, `voidtools.Everything`, `ShareX.ShareX`, `Telegram.TelegramDesktop`, `qBittorrent.qBittorrent`, `Bitwarden.Bitwarden`, `KeePassXCTeam.KeePassXC`).
- `scripts/verify-apps.mjs`: for every entry runs `winget show --id <id> --exact --accept-source-agreements --disable-interactivity` and prints the IDs that fail (read-only, allowed unattended).

- [ ] **Step 1:** Write failing tests in `apps.rs`:
  - `catalog_ids_are_safe_and_unique`: every id matches `^[A-Za-z0-9][A-Za-z0-9.+_-]*$`, no duplicates, category ∈ the six names.
  - `parses_winget_export`: sample JSON `{"Sources":[{"Packages":[{"PackageIdentifier":"mozilla.firefox"},{"PackageIdentifier":"Other.App"}]}]}` → `["Mozilla.Firefox"]`.
  - `rejects_unknown_ids`: `apps_run` validation helper `fn validate(ids: &[String], known: &[AppEntry]) -> Result<(), String>` rejects `"Foo.Bar"` and `"Mozilla.Firefox & calc"`.
  - `app_exit_codes`: `outcome("install", 0)` Ok, `outcome("update", 0x8A15002Bu32 as i32)` Ok("already up to date"), `outcome("install", 1)` Err containing `"0x1"`.
  - `winget_args_shapes`: install args start with `["install", "--id", id, "--exact"]` and contain `"--silent"`; unknown action Err.
- [ ] **Step 2:** `cargo test apps` → FAIL.
- [ ] **Step 3:** Implement; write `apps.json`; run `node scripts/verify-apps.mjs` and remove or fix every failing ID.
- [ ] **Step 4:** `cargo test`, clippy, fmt clean; verify script prints no failures.
- [ ] **Step 5:** Commit `Apps: curated winget catalog and batch commands`.

### Task 6: Apps page

**Files:**
- Create: `src/pages/Apps.tsx`
- Modify: `src/lib/store.ts` (`PageName` adds `"apps"`), `src/App.tsx` (route), `src/components/Shell.tsx` (nav item under Tools with `Package` icon from lucide, key `nav.apps`; palette pages list), `src/pages/Home.tsx` (tools grid tile "Apps", `home.tool.apps`), `src/lib/api.ts`, `src/lib/types.ts`, `src/lib/mock.ts`, `src/locales/en/ui.json`, `src/styles.css` only if a new class is needed

**Interfaces:**
- Consumes: Task 5 commands. Produces TS `api.listApps(): Promise<AppEntry[]>`, `api.appsInstalled(): Promise<string[]>`, `api.appsRun(action: "install"|"update"|"uninstall", ids: string[], onProgress): Promise<BatchResult>`, and `runApps(action, ids)` in `src/lib/actions.ts` (busy state + progress + toast, same pattern as `runBatch`; returns after refreshing the installed list).
- Page: `PageHeader` "Apps", lead "Install, update and remove common apps in one go with winget, Windows' package manager."; search box; groups by category with sticky headings and per-group select (reuse the Wizard's `.wizard-group` pattern); each row: checkbox, name, desc, "Installed" chip; sticky bar with "Install", "Update", "Uninstall" for the selection (Install disabled when every selected app is installed, Update/Uninstall when none is); Uninstall asks with a `Dialog` listing the apps. winget missing → `EmptyState` with the error text. Mock: `apps_installed` returns two IDs; `apps_run` simulates progress and updates the mock installed set.

- [ ] **Step 1:** Write `src/lib/apps.test.ts` for a pure helper `selectionActions(selected: string[], installed: string[]) -> { install: string[]; update: string[]; uninstall: string[] }` (install = selected not installed; update and uninstall = selected and installed). Put it in `src/lib/apps.ts`.
- [ ] **Step 2:** `npx vitest run src/lib/apps.test.ts` → FAIL.
- [ ] **Step 3:** Implement helper, api, mock, action and page; add CHANGELOG Added line.
- [ ] **Step 4:** tsc, vitest, vite build pass; scripted screenshots of the Apps page (default theme and one light theme), install two apps in the mock and confirm the chips update and History shows the batch.
- [ ] **Step 5:** Commit `Apps page`.

### Task 7: Profiles hold apps

**Files:**
- Modify: `src/lib/store.ts` (`Profile.apps?: string[]`), `src/lib/profiles.ts`, `src/lib/profiles.test.ts`, `src/pages/Settings.tsx`, `src/locales/en/ui.json`

**Interfaces:**
- Consumes: `api.appsInstalled`, `runApps`.
- Produces: `switchPlan(target, previous, states, installedApps?: string[], targetApps?: string[])` now also returns `installApps: string[]` = `targetApps` not in `installedApps`. Never uninstalls.
- Save dialog: checkbox "Also include the N curated apps installed now" (checked by default when N > 0; hidden when winget is missing). Switch dialog adds "N apps will be installed" when non-zero; on confirm runs the tweak batch, then `runApps("install", plan.installApps)`.

- [ ] **Step 1:** Add tests to `profiles.test.ts`: `installApps` lists only missing apps; profiles without `apps` give `[]`.
- [ ] **Step 2:** `npx vitest run src/lib/profiles.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** tsc + vitest pass; preview: save a profile with apps, switch, confirm the dialog text and the mock install.
- [ ] **Step 5:** Commit `Profiles can install apps`.

### Task 8: Docs, version, merge (stop before tagging)

**Files:**
- Modify: `README.md` (feature rows: Guard, Apps; banner alt only if counts change), `site/src/content/docs/guides/guard.md` + `site/src/content/docs/guides/apps.md` (new pages; add to `site/astro.config.mjs` sidebar under "Using Lathe"), `KNOWN_LIMITATIONS.md`, `CHANGELOG.md` (rename Unreleased → `## 0.2.0`), `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` (version `0.2.0`), `src-tauri/Cargo.lock` (via build)
- KNOWN_LIMITATIONS lines: "Guard only checks tweaks Lathe applied and recorded."; "Lathe runs elevated, so winget runs elevated too. A few installers that install per user (for example Spotify) refuse to run elevated; those apps fail with winget's exit code."; "App updates use `winget upgrade`; Lathe does not list which apps have updates."

- [ ] **Step 1:** Write the docs and version bump; `cd site && npm run build` → builds, Features page regenerated.
- [ ] **Step 2:** Full checks: tsc, vitest, vite build, cargo fmt/clippy/test → all pass.
- [ ] **Step 3:** Merge `release-0.2` into `main` (`--no-ff`), push `main`, wait for CI and Docs workflows → both success. Do NOT create a tag.
- [ ] **Step 4:** Update the repo description if counts changed (`gh repo edit --description`). Update memory note `lathe-next-major-release` with what shipped and what is left.
- [ ] **Step 5:** Leave the user this smoke-test checklist (they click "Yes" on UAC; then tag `v0.2.0` after it passes):
  1. Launch, enable Guard → tray icon appears; close window → app stays in tray; launch again → same window focuses (no second process).
  2. Apply "Show file extensions", reset it by hand in Explorer options, tray "Check now" (auto mode) → re-applied, toast shown, History shows "reapplied by Guard"; roll it back from History.
  3. Sign out and in → Lathe starts hidden in the tray (task "Lathe Guard" in Task Scheduler, run level highest).
  4. Apps: install 7-Zip, update it, uninstall it; winget progress and Activity entries correct.
  5. Earlier untested items: bcdedit boot-logo state, Restart Explorer, profiles switch, Home health card.
