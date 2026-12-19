# Contributing to Lathe

Thank you for helping. This guide covers how to propose changes and what reviewers check.

## Ground rules

- Every tweak must be reversible and verifiable. A tweak without a source or a reproducible test will not be merged.
- No telemetry, analytics or new network calls. The updater and the community gallery are the only network features, and both are opt-out or opt-in.
- Keep the tone calm and factual in UI text and docs. No slang or marketing language.
- Do not add third-party trademarks, logos, icons, wallpapers or fonts you have no right to ship.

## Workflow

1. Fork the repository and create a branch.
2. Make the change. Keep each pull request focused on one thing.
3. Run the checks from the README (`npm run typecheck`, `npm test`, `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` with `LATHE_NO_ELEVATE=1`).
4. If you changed the catalog, run `npm run catalog` and commit the generated files.
5. Open a pull request. Describe what changed and how you tested it.

## Tweak pull requests

Include in the description:

- The source: a Microsoft Learn page, an ADMX policy name, or the steps you used to verify the effect.
- The Windows builds you tested on.
- Whether the change needs a restart, sign-out or Explorer restart.

Reviewers check that:

- Detect, apply and revert all work, and revert restores the previous state.
- The risk level is honest. "Safe" means no loss of function a typical user would notice.
- The OS and hardware gates are correct.
- The description says what the tweak does, not what it promises.

## Code style

- Rust: `cargo fmt` and clippy with no warnings. System access goes through the `SystemOps` trait so the engine stays testable with `MockOps`.
- TypeScript: strict mode. All user-facing text goes through i18next. All colours, radii, spacing, fonts, blur, shadows and motion come from theme tokens.
- New logic gets a test.

## Reporting problems

Open an issue with your Windows edition and build (`winver`), the tweak ID, and the text from the Activity page.
