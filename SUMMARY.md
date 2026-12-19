# Lathe: project summary

Lathe is a Windows 10/11 tuning app: debloat, privacy, performance and cleanup, with every change reversible. Built with Tauri v2 (Rust) and React + TypeScript.

Latest release: **v0.1.2** (19 December 2026), https://github.com/mythiumv/lathe/releases

## What it has

- 306 tweaks in 16 categories (277 on a typical Windows 11 PC), each with a risk rating, a plain description and an exact revert. Lathe records the previous value before every change.
- Danger Zone for risky tweaks: hold to confirm, then type a phrase.
- Smart Optimize: proposes safe tweaks for your hardware and goal.
- Cleanup, Startup apps, Monitor, Benchmark and an activity log.
- 67 themes, including the flagship Fluid; a theme editor; share codes and a theme gallery. A theme can also set the layout (classic, floating sidebar, icon rail, top tabs, bottom dock, flat pages, tile home screen).
- English and German interface, right-to-left support.
- Command line and scheduled maintenance.
- No telemetry. The only network use is the optional update check and theme gallery, and the Network activity page lists every request.
- Installer and portable exe, with signed auto-updates.

## Where things are

| Path | Contents |
|---|---|
| `catalog/src/*.mjs` | Tweak definitions. `npm run catalog` builds `src-tauri/catalog/catalog.json` and `src/locales/en/tweaks.json` |
| `src-tauri/src/engine/` | Apply, detect and revert |
| `src-tauri/src/store.rs` | Saved undo records, settings and logs |
| `src-tauri/src/` | Cleanup, CLI, hardware, monitor, benchmark and network |
| `src/pages/`, `src/components/` | User interface |
| `scripts/gen-themes.mjs` | Generates the built-in themes into `src/themes/builtin/` |
| `gallery/` | Online theme gallery |
| `scripts/latest-json.mjs`, `scripts/verify-update.mjs` | Release helpers |

## Develop and test

```
npm install
npm run dev          # interface only, with sample data, at http://localhost:1420
npx tauri dev        # the real app
npm test             # front-end and catalog tests
npm run typecheck
cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings
```

GitHub runs the same checks on every push.

## Release

Releases are built and signed on the developer's PC. The updater signing key is not stored on GitHub, so the release workflow on GitHub skips itself. The steps are in `README.md`; in short:

1. Bump the version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `src-tauri/Cargo.lock`. Add a `CHANGELOG.md` entry.
2. Run `npx tauri build` with `TAURI_SIGNING_PRIVATE_KEY` set to the key file.
3. Run `node scripts/latest-json.mjs`, then copy `lathe.exe` to `Lathe-<version>-portable.exe`.
4. Publish with `gh release create`, attaching the installer, its `.sig`, `latest.json` and the portable exe.
5. Check with `node scripts/verify-update.mjs`.

## Open items

- The exe and installer have no code-signing certificate, so Windows SmartScreen warns on first run. Fixing this needs a paid certificate.
- Only tested on one Windows 11 PC. Windows 10 and non-English Windows are untested; see `KNOWN_LIMITATIONS.md`.
- Tweak descriptions are English only. The German translation covers the interface.

See also `PLAN.md` (original plan), `CHANGELOG.md`, `KNOWN_LIMITATIONS.md` and `CONTRIBUTING.md`.
