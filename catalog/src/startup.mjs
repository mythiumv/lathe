import { t, dword, cmd, LCV } from "../lib.mjs";

export const category = "startup";
const SYS = `${LCV}\\Policies\\System`;
const BCD = (args) => `bcdedit ${args} | Out-Null; if ($LASTEXITCODE) { throw 'bcdedit failed' }`;

export default [
  t("startup.fast_startup_off", "Turn off Fast Startup", "Shutdown fully closes the Windows kernel, which avoids issues with dual boot, drivers and pending updates. Cold boots take a little longer.",
    { risk: "moderate", recommended: false }, [dword("HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power", "HiberbootEnabled", 0, 1)]),
  t("startup.verbose_status", "Show detailed status messages", "Shows what Windows is doing during startup, shutdown, sign-in and sign-out instead of \"Please wait\".",
    { goals: ["work"] }, [dword(SYS, "VerboseStatus", 1)]),
  t("startup.boot_logo_off", "Hide the boot logo and spinner", "Disables the graphical boot animation. Boot time is not noticeably affected.",
    { risk: "moderate", recommended: false, verified: "bcdedit bootuxdisabled on the current boot entry. Detection checks that the value exists, because bcdedit translates Yes and No." },
    [cmd(BCD("/set '{current}' bootuxdisabled on"), BCD("/deletevalue '{current}' bootuxdisabled"), // bcdedit translates Yes/No, so this checks that the value exists: apply sets it, revert deletes it.
    // shortcut: a value someone set to "No" by hand reads as applied; read the BCD element through WMI if that matters.
    "[bool]((bcdedit /enum '{current}') -match '^bootuxdisabled\\s+\\S')")]),
  t("startup.boot_timeout", "Shorter boot menu timeout", "Shows the boot menu for 3 seconds instead of 30 on multi-boot PCs.",
    { risk: "moderate", recommended: false, verified: "bcdedit /timeout; the previous value is read from the boot manager entry and restored on revert." },
    [cmd(BCD("/timeout 3"), BCD("/timeout {prev}"), "[bool]((bcdedit /enum '{bootmgr}') -match '^timeout\\s+3$')",
         { capture: "((bcdedit /enum '{bootmgr}') -match '^timeout\\s+\\d+') -replace '\\D',''", default: "30" })]),
  t("startup.legacy_boot_menu", "Use the legacy F8 boot menu", "Enables the classic text boot menu so you can press F8 for Safe Mode. Adds a short pause at boot.",
    { risk: "advanced", recommended: false },
    [cmd(BCD("/set '{default}' bootmenupolicy legacy"), BCD("/set '{default}' bootmenupolicy standard"), "[bool]((bcdedit /enum '{default}') -match '^bootmenupolicy\\s+Legacy')")]),
  t("startup.no_lock_screen", "Skip the lock screen", "Goes straight to the sign-in screen. Honoured on Enterprise and Education editions only.",
    { risk: "moderate", recommended: false }, [dword("HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Personalization", "NoLockScreen", 1)]),
  t("startup.no_auto_restart", "Don't restart for updates while signed in", "Windows Update waits for you to restart instead of restarting automatically while you are signed in.",
    { goals: ["work", "gaming", "balanced", "competitive", "streaming"] }, [dword("HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU", "NoAutoRebootWithLoggedOnUsers", 1)]),
  t("startup.no_arso", "Don't use sign-in info to finish updates", "Windows no longer signs you in automatically after an update restart to finish setup.",
    { goals: ["privacy"] }, [dword(SYS, "DisableAutomaticRestartSignOn", 1)]),
  t("startup.chkdsk_timeout", "Shorter disk check countdown", "Reduces the countdown before a scheduled disk check starts from 8 to 3 seconds.",
    { recommended: false }, [dword("HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager", "AutoChkTimeout", 3)]),
];
