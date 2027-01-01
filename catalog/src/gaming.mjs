import { t, dword, sz, svc, MMCSS } from "../lib.mjs";

export const category = "gaming";
const GCS = "HKCU\\System\\GameConfigStore";
const GB = "HKCU\\Software\\Microsoft\\GameBar";
const ACC = "HKCU\\Control Panel\\Accessibility";

export default [
  t("gaming.game_mode", "Turn on Game Mode", "Ensures Game Mode is on, so Windows prioritises the game and pauses some background activity such as driver installs.",
    { goals: ["gaming", "ultra", "competitive", "streaming"] }, [dword(GB, "AutoGameModeEnabled", 1), dword(GB, "AllowAutoGameMode", 1)]),
  t("gaming.hags", "Hardware-accelerated GPU scheduling", "Lets the GPU manage its own memory scheduling. Needs a supported GPU and driver (NVIDIA GTX 10 series, AMD RX 5000, Intel Arc or newer). Results vary by game.",
    { risk: "moderate", min: 19041, reboot: "reboot", goals: ["gaming", "ultra", "competitive"], verified: "Same value as Settings > Display > Graphics > Hardware-accelerated GPU scheduling." },
    [dword("HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers", "HwSchMode", 2, 1)]),
  t("gaming.game_dvr", "Disable background game recording", "Turns off Game DVR background recording and Game Bar capture, which use GPU and disk while you play.",
    { goals: ["gaming", "ultra", "competitive", "battery"] },
    [dword(GCS, "GameDVR_Enabled", 0, 1), dword(`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR`, "AppCaptureEnabled", 0, 1),
     dword("HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR", "AllowGameDVR", 0)]),
  t("gaming.fso", "Disable fullscreen optimizations globally", "Asks Windows to use exclusive fullscreen where games support it. The effect depends on the game and Windows build; the per-game Compatibility setting is more reliable.",
    { risk: "moderate", goals: ["gaming"], recommended: false },
    [dword(GCS, "GameDVR_FSEBehaviorMode", 2, 0), dword(GCS, "GameDVR_HonorUserFSEBehaviorMode", 1, 0), dword(GCS, "GameDVR_FSEBehavior", 2), dword(GCS, "GameDVR_DXGIHonorFSEWindowsCompatible", 1, 0)]),
  t("gaming.mouse_acceleration", "Disable mouse acceleration", "Turns off \"Enhance pointer precision\" so pointer movement matches hand movement 1:1.",
    { goals: ["gaming", "competitive"], reboot: "signout" },
    [sz("HKCU\\Control Panel\\Mouse", "MouseSpeed", "0", "1"), sz("HKCU\\Control Panel\\Mouse", "MouseThreshold1", "0", "6"), sz("HKCU\\Control Panel\\Mouse", "MouseThreshold2", "0", "10")]),
  t("gaming.gamebar_startup_panel", "Hide the Game Bar startup tip", "Stops the Game Bar tip that appears when a game starts.",
    { goals: ["gaming", "competitive", "streaming"] }, [dword(GB, "ShowStartupPanel", 0, 1)]),
  t("gaming.gamebar_controller", "Don't open Game Bar with the controller button", "Pressing the Xbox button on a controller no longer opens Game Bar.",
    { risk: "moderate", goals: ["gaming", "competitive"], recommended: false }, [dword(GB, "UseNexusForGameBarEnabled", 0, 1)]),
  t("gaming.sticky_keys", "Disable the Sticky Keys shortcut", "Pressing Shift five times no longer opens the Sticky Keys prompt mid-game.",
    { goals: ["gaming", "competitive", "streaming"], reboot: "signout" }, [sz(`${ACC}\\StickyKeys`, "Flags", "506", "510")]),
  t("gaming.toggle_keys", "Disable the Toggle Keys shortcut", "Holding Num Lock for five seconds no longer turns on Toggle Keys.",
    { goals: ["gaming", "competitive", "streaming"], reboot: "signout" }, [sz(`${ACC}\\ToggleKeys`, "Flags", "58", "62")]),
  t("gaming.filter_keys", "Disable the Filter Keys shortcut", "Holding right Shift for eight seconds no longer turns on Filter Keys.",
    { goals: ["gaming", "competitive", "streaming"], reboot: "signout" }, [sz(`${ACC}\\Keyboard Response`, "Flags", "122", "126")]),
  t("gaming.system_responsiveness", "Reserve less CPU for background multimedia tasks", "Lowers the CPU share the Multimedia Class Scheduler reserves for low-priority work from 20% to 10%. Only affects apps that register with MMCSS, such as audio software and some games.",
    { risk: "moderate", goals: ["gaming", "competitive"], reboot: "reboot", verified: "SystemResponsiveness is documented in Microsoft's MMCSS documentation (default 20, minimum 10)." },
    [dword(MMCSS, "SystemResponsiveness", 10, 20)]),
  t("gaming.mpo", "Disable multiplane overlay (MPO)", "Turns off MPO in the desktop compositor. GPU vendors suggest this when you see flicker or stutter, especially with multiple monitors. May slightly raise power use.",
    { risk: "advanced", reboot: "reboot", verified: "OverlayTestMode=5 is the workaround published by NVIDIA for MPO-related flicker." },
    [dword("HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm", "OverlayTestMode", 5)]),
  t("gaming.keyboard_delay", "Shortest keyboard repeat delay", "Held keys start repeating sooner (the shortest delay in Keyboard settings).",
    { goals: ["gaming", "competitive"], reboot: "signout" }, [sz("HKCU\\Control Panel\\Keyboard", "KeyboardDelay", "0", "1")]),
  t("gaming.windowed_optimizations", "Optimizations for windowed games", "Uses the modern flip presentation model for older DirectX 10/11 games in windowed and borderless mode, which lowers latency. This setting replaces the DirectX graphics settings string; revert restores the original string.",
    { risk: "moderate", os: "w11", min: 22621, goals: ["gaming", "competitive"], recommended: false, verified: "Value written by Settings > Display > Graphics > Optimizations for windowed games." },
    [sz("HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences", "DirectXUserGlobalSettings", "SwapEffectUpgradeEnable=1;")]),
  t("gaming.xbox_services", "Disable Xbox Live services", "Disables the Xbox sign-in, cloud save, networking and accessory services. Game Pass, Xbox sign-in in games and Xbox controller firmware updates stop working.",
    { risk: "moderate", tags: ["service"] },
    [svc("XblAuthManager"), svc("XblGameSave"), svc("XboxNetApiSvc"), svc("XboxGipSvc")]),
];
