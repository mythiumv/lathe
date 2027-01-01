---
title: "Game settings"
description: "Tune Rainbow Six Siege for your PC and compare its benchmark runs."
---

The **Game settings** page under Tools reads the settings file of Rainbow Six Siege and the reports of its benchmark. Siege is the only supported game so far.

## Change settings

1. Close Siege. It overwrites its settings when it exits, so Lathe does not change them while it runs.
2. Choose **Most FPS** or **Keep the looks**.
3. Untick what you want to keep, then choose **Change settings**.

Advice depends on your PC. NVIDIA Reflex is only suggested with an NVIDIA card. If your last benchmark shows that the processor is the limit, graphics settings are listed but not ticked, because they would change little. Graphics settings are only suggested when Overall Quality is set to Custom in the game.

**Undo** puts the previous values back, except for settings you changed in the game since. Lathe also keeps a copy of the file, `siege-backup.ini`, in its data folder.

## Compare benchmarks

1. Choose **Start Siege** and run the benchmark from the game's options.
2. Come back to Lathe. The result is at the top of the list.

Each run shows the average, lowest and highest FPS that Siege reports, the change from the run before, and the settings that differ. A change under 3% is shown as about the same, because two runs with equal settings differ that much.

If Siege uses several accounts on this PC, Lathe uses the one played last.
