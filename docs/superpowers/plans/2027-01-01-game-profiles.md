# Game profiles, command line and new goals: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Lathe 0.3: profiles that follow a running game, a fuller command line, and three Smart Optimize goals.

**Architecture:** `profiles.rs` holds profile parsing and switching for the tray and the command line. `games.rs` is a state machine (`tick`) over the running program names, with its session kept in settings. `lib.rs` runs the loop, the tray and the exit hook.

**Tech stack:** Rust, Tauri v2, React, vitest. No new dependencies; the `windows` crate gets the ToolHelp feature.

**Spec:** `docs/superpowers/specs/2027-01-01-game-profiles-design.md`

## Global constraints

- English only. Tweak and theme counts do not change.
- Never open a handle to another process to find games.
- Build and test with `LATHE_NO_ELEVATE=1`. Tests use `MockOps`, never the real system.

## Review focus

- Lathe dies during a game: the next start restores the exact earlier values (Task 2).
- The user reverts a tweak by hand during the game: the exit must not write Windows defaults (Task 2).
- The launcher restarts the game's process: no flapping (Task 2).
- The game replaces a power plan Lathe had applied: that plan comes back (Task 2).
- The command line changes settings while the window is open: neither loses the other's change (Task 1).

### Task 1: Profiles in the backend, settings shared between processes
**Files:** create `src-tauri/src/profiles.rs`; modify `store.rs`, `lib.rs`.
**Produces:** `Profile { id, name, ids, games }`, `list(&Value) -> Vec<Profile>`, `switch(ops, cat, store, platform, &Profile) -> Switched { applied, reverted, failed }`.
- [ ] Tests: switching applies what is missing and reverts only the previous profile's extras; Danger Zone IDs are skipped; `patch_settings` keeps a key another `Store` wrote.
- [ ] Implement, run `cargo test`, commit.

### Task 2: Game sessions
**Files:** create `src-tauri/src/games.rs`; modify `Cargo.toml`.
**Produces:** `live(&Tweak, &Platform) -> bool`, `linked(&Value) -> bool`, `running() -> Vec<String>`, `tick(ops, cat, store, platform, &[String], &mut u8) -> bool`, `end(ops, cat, store)`.
- [ ] One test per line in Review focus, plus: already applied tweaks are untouched, dry run does nothing, profile switch during the game keeps its tweaks.
- [ ] Implement, run, commit.

### Task 3: Tray, loop, exit hook, sign-in task
**Files:** modify `lib.rs`, `commands.rs`, `guard.rs` if needed.
**Produces:** commands `games_sync`; event `changed`; `TweakView.live`.
- [ ] Implement, `cargo clippy --all-targets -- -D warnings`, commit.

### Task 4: Command line
**Files:** modify `cli.rs`.
- [ ] Tests for argument handling, unknown profile (2), unknown ID (1), revert all, status text.
- [ ] Implement, run, commit.

### Task 5: Settings page
**Files:** modify `Settings.tsx`, `store.ts`, `types.ts`, `api.ts`, `mock.ts`, `ui.json`.
- [ ] Link and unlink games in the profile dialog, live count, running chip, refresh on `changed`. Check in the browser preview. Commit.

### Task 6: Goals
**Files:** modify `catalog/src/*.mjs`, `Wizard.tsx`, `ui.json`; test `ultra.test.ts`.
- [ ] Tests: each goal has picks; Streaming never turns recording off; Battery life has no power plan; Competitive picks one plan. Run `npm run catalog`. Commit.

### Task 7: Docs and version 0.3.0
**Files:** README, `site` (sync script), CHANGELOG, KNOWN_LIMITATIONS, version fields.
- [ ] Full CI command set passes. Commit.
