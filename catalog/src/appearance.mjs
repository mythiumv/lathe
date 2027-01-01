import { t, dword, sz, CV, ADV, CDM } from "../lib.mjs";

export const category = "appearance";
const PERS = `${CV}\\Themes\\Personalize`;
const ICONS = `${CV}\\Explorer\\HideDesktopIcons\\NewStartPanel`;
const o = (extra) => ({ recommended: false, ...extra });

export default [
  t("look.dark_apps", "Dark mode for apps", "Apps that follow the Windows theme use dark mode.", o({}), [dword(PERS, "AppsUseLightTheme", 0, 1)]),
  t("look.dark_system", "Dark mode for Windows", "The taskbar, Start and other system surfaces use dark mode.", o({ reboot: "explorer" }), [dword(PERS, "SystemUsesLightTheme", 0, 1)]),
  t("look.transparency_off", "Turn off transparency effects", "Makes the taskbar, Start and windows opaque. Slightly reduces GPU work.", o({ goals: ["gaming", "ultra", "competitive", "battery"] }), [dword(PERS, "EnableTransparency", 0, 1)]),
  t("look.accent_title_bars", "Accent colour on title bars and borders", "Uses your accent colour for window title bars and borders.", o({}), [dword("HKCU\\Software\\Microsoft\\Windows\\DWM", "ColorPrevalence", 1, 0)]),
  t("look.accent_taskbar", "Accent colour on Start and taskbar", "Uses your accent colour for Start and the taskbar. Requires dark mode for Windows.", o({}), [dword(PERS, "ColorPrevalence", 1, 0)]),
  t("look.auto_accent", "Pick accent colour from the wallpaper", "Windows picks an accent colour that matches your background automatically.", o({}), [sz("HKCU\\Control Panel\\Desktop", "AutoColorization", "1", "0")]),
  t("look.animations_off", "Turn off window animations", "Windows open, close, minimise and maximise instantly.", o({ goals: ["ultra"], reboot: "signout" }),
    [sz("HKCU\\Control Panel\\Desktop\\WindowMetrics", "MinAnimate", "0", "1"), dword(ADV, "TaskbarAnimations", 0, 1)]),
  t("look.jpeg_quality", "Full-quality wallpapers", "Stops Windows recompressing JPEG wallpapers to 85% quality. Applies the next time you set a wallpaper.", { goals: ["balanced"] },
    [dword("HKCU\\Control Panel\\Desktop", "JPEGImportQuality", 100)]),
  t("look.no_startup_sound", "Turn off the startup sound", "Windows no longer plays a sound at startup.", o({}),
    [dword("HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Authentication\\LogonUI\\BootAnimation", "DisableStartupSound", 1, 0)]),
  t("look.sign_in_blur_off", "Disable blur on the sign-in screen", "Shows the sign-in background image without the acrylic blur.", o({}),
    [dword("HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System", "DisableAcrylicBackgroundOnLogon", 1)]),
  t("look.hide_spotlight_icon", "Hide the \"Learn about this picture\" icon", "Removes the Windows Spotlight icon from the desktop.", o({ os: "w11" }),
    [dword(ICONS, "{2cc5ca98-6485-489a-920e-b3e88a6ccce3}", 1, 0)]),
  t("look.this_pc_icon", "Show This PC on the desktop", "Adds the This PC icon to the desktop.", o({ reboot: "explorer" }), [dword(ICONS, "{20D04FE0-3AEA-1069-A2D8-08002B30309D}", 0, 1)]),
  t("look.user_folder_icon", "Show your user folder on the desktop", "Adds your user folder icon to the desktop.", o({ reboot: "explorer" }), [dword(ICONS, "{59031a47-3f72-44a7-89c5-5595fe6b30ee}", 0, 1)]),
  t("look.hide_recycle_bin", "Hide the Recycle Bin desktop icon", "Removes the Recycle Bin from the desktop. Open it from File Explorer instead.", o({ reboot: "explorer" }),
    [dword(ICONS, "{645FF040-5081-101B-9F08-00AA002F954E}", 1, 0)]),
  t("look.snap_flyout", "Disable snap layouts on the maximise button", "Hovering over the maximise button no longer opens snap layouts. Win+Z still works.", o({ os: "w11" }), [dword(ADV, "EnableSnapAssistFlyout", 0, 1)]),
  t("look.snap_assist", "Disable Snap Assist suggestions", "Snapping a window no longer suggests other windows to fill the remaining space.", o({}), [dword(ADV, "SnapAssist", 0, 1)]),
  t("look.aero_shake", "Disable title bar shake to minimise", "Shaking a window by its title bar no longer minimises other windows.", o({}), [dword(ADV, "DisallowShaking", 1, 0)]),
  t("look.spotlight_lock", "Stop Windows Spotlight on the lock screen", "Stops downloading rotating Spotlight images for the lock screen. Choose a picture or slideshow in Settings.", o({ goals: ["privacy"] }),
    [dword(CDM, "RotatingLockScreenEnabled", 0, 1)]),
];
