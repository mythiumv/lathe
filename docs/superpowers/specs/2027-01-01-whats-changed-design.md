# Lathe 0.4: what Windows Update changed, app updates, AMD and Intel GPU usage

Second release of the roadmap in `2027-01-01-game-profiles-design.md`.

## What Windows Update changed

- Guard only watches tweaks Lathe applied. Lathe now also keeps a snapshot of the state of every tweak, with the Windows build it was taken on. It is refreshed whenever Lathe reads all states, and every 6 hours while Lathe runs in the tray.
- When the build number differs from the snapshot's, Lathe compares the two and keeps a report: each tweak that went from on to off or the other way around.
- Changes Lathe made since the snapshot are left out, using the activity log.
- Home shows the report until it is dismissed, with a list and a button that puts everything back, except in the Danger Zone. Tweaks in the report are not listed again in the reset card.
- Limit: a setting changed by hand between the last snapshot and the update is listed too. The text says "since the update", not "by the update".

## App updates

- The Apps page shows which installed apps have an update, with both versions, and an Update all button.
- Source: `winget upgrade`. It has no machine-readable output, so Lathe looks for the IDs it knows and reads the versions after them. Headers are translated, IDs are not.
- The list loads after the page, so a slow winget does not hold it up. A failure leaves the page as it was.

## AMD and Intel GPU usage

- Without an NVIDIA card, Monitor reads the Windows GPU counters (PDH) that Task Manager uses. Usage is that of the busiest engine.
- DXGI gives the adapter's name, memory size and the ID that links it to the counters. With several adapters, the one with the most dedicated memory is used.
- Graphics built into the processor have almost no dedicated memory, so shared memory is shown for them.
- Temperature stays N/A. Untested on AMD and Intel hardware; the counters were checked on an NVIDIA card.

## Approaches

- GPU: **PDH** (chosen: fast, English counter names in every language), WMI (first query took 5.7 s), vendor libraries (0.5).
- Changes: **state snapshot** (chosen: reuses detection), or exporting registry keys (noisy, hard to explain).
