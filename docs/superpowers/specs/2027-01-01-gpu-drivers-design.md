# Lathe 0.5: AMD and NVIDIA driver settings

Third release of the roadmap in `2027-01-01-game-profiles-design.md`.

- Ten tweaks change settings that are normally set in the NVIDIA app, the NVIDIA Control Panel or AMD Adrenalin. They behave like every other tweak: state is read from the driver, the previous value is recorded, and revert puts it back.
- New action type `driver` with a vendor, a setting name and a value. The names Lathe accepts are fixed in `driver.rs`.
- NVIDIA: NVAPI driver settings, base profile (the global settings). A setting that was never changed is reset to the driver's own default on revert, not to a copied value.
- AMD: ADLX, on the discrete card when there is one. AMD settings always have a value, so that value is recorded.
- Both libraries come with the driver and are loaded from System32 only. Nothing is bundled. Without the driver, the tweaks read as unavailable.
- Anti-Lag and Chill switch each other off in the driver, so their tweaks form a group and set both values.
- AMD tweaks are labelled experimental: there is no AMD card to test on. The code is checked against a stand-in driver built from AMD's own header (`src-tauri/tests/fake_adlx.c`). Smart Optimize does not pick them.
- Driver settings are read when a game starts, so game profiles do not switch them.

## Approaches

- **Vendor libraries** (chosen: documented, and the vendor apps show the change), or writing the registry values behind them (undocumented, differ per driver version).
- **Own small bindings** (chosen), or the crates `nvapi` (last updated 2022) and `adlx` (alpha).
