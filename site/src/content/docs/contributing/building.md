---
title: "Build from source"
description: "Toolchain, development build, checks and project layout."
---

Build on Windows, not in WSL. You need:

- Rust stable (MSVC toolchain): `winget install Rustlang.Rustup`
- Visual Studio Build Tools with the "Desktop development with C++" workload
- Node.js 20 or later

```powershell
npm ci
npm run tauri dev       # development window with hot reload
npm run tauri build     # NSIS installer in src-tauri/target/release/bundle/nsis
```

The release build of `src-tauri/target/release/lathe.exe` is also the portable app. See [Portable mode](/lathe/guides/install/#portable-mode).

## Checks

```powershell
npm run typecheck
npm test
cd src-tauri
$env:LATHE_NO_ELEVATE = "1"   # test binaries must not request elevation
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

`cargo test -- --ignored audit_live` runs a read-only audit of the whole catalog against the current machine. It changes nothing and prints the tweaks whose targets are missing.

To develop the UI without Windows, run `npm run dev` and open http://localhost:1420. A mock backend in `src/lib/mock.ts` stands in for the Rust commands.

## Project layout

```
catalog/            tweak definitions (source of truth) and the build script
scripts/            theme generator, release helpers, README art (scripts/readme)
src/                React UI: pages, components, theme engine, i18n, mock backend
src-tauri/src/      Rust: engine, system layer (real and mock), store, CLI, monitor, cleanup
.github/workflows/  CI and release
```

See [PLAN.md](https://github.com/mythiumv/lathe/blob/main/PLAN.md) for the architecture.
