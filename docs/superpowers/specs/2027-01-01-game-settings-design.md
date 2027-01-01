# Lathe 0.6: game settings and benchmarks

Last release of the roadmap in `2027-01-01-game-profiles-design.md`. Rainbow Six Siege first.

- New page **Game settings** under Tools. It reads Siege's `GameSettings.ini` and its benchmark reports from `Documents\My Games\Rainbow Six - Siege`. With several accounts, the one played last is used.
- Two goals: **Most FPS** and **Keep the looks**. Lathe lists the settings it would change, with the reason, and changes only the ones left ticked.
- Advice depends on the PC: Reflex only with an NVIDIA card. When the last benchmark shows that the processor is the limit, graphics settings are listed but not ticked, because they would change little.
- Lathe only recommends values whose meaning is certain: off or the lowest step, as shown in the game's own reports. It recommends nothing for quality while the game uses a preset, because the file then holds other values than the game uses.
- Undo puts back the previous value of each setting, except where it was changed since. A copy of the file is kept in Lathe's data folder.
- The file is not written while Siege runs, because the game overwrites it on exit.
- Benchmarks: a button starts the game. The person starts the benchmark in the game's options. Lathe does not press keys in a game with anti-cheat. New reports show up when Lathe's window gets focus.
- Results show average, lowest and highest FPS as the game reports them, the change from the run before and the settings that differ. Under 3% is called about the same.

## Approaches

- **Read and write the game's own files** (chosen: what the game itself does, no contact with the running game), or hooking into the game as overlays do (risks a ban).
- Benchmark: **the game's own** (chosen: repeatable), or measuring frames ourselves with ETW (varies per match, large).

## Other games

A game can be added when it keeps settings in a readable file and writes its benchmark results to disk. `siege.rs` holds everything that is specific to Siege.
