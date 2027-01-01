import { t, dword, cmd, powercfg, powerPlan, SUB } from "../lib.mjs";

export const category = "power";
const ULT = "1d1e5a5e-0b4c-4f6e-9f2a-6c1a7a1e1a7e";

export default [
  t("power.ultimate_plan", "Ultimate Performance power plan", "Adds and activates the hidden Ultimate Performance plan, which keeps the CPU and devices at full readiness. Uses more power; not useful on battery. Revert switches back to your previous plan and removes the added one.",
    { group: "powerPlan", risk: "moderate", goals: ["gaming", "ultra", "competitive", "streaming"], hw: { chassis: "desktop" }, verified: "powercfg -duplicatescheme of Microsoft's built-in Ultimate Performance scheme e9a42b02-d5df-448d-aa00-03f14749eb61." },
    // ULT is Lathe's own GUID for the copy, so deleting it never touches a user's plan.
    [powerPlan(ULT, `if (-not (powercfg /list | Select-String '${ULT}')) { powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61 ${ULT} | Out-Null }; `, `; powercfg /delete ${ULT} | Out-Null`)]),
  t("power.high_performance_plan", "High performance power plan", "Activates the built-in High performance plan. Not available on some modern-standby laptops. Revert switches back to your previous plan.",
    { goals: ["ultra", "competitive"], group: "powerPlan", risk: "moderate", recommended: false }, [powerPlan("8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c")]),
  t("power.hibernate_off", "Turn off hibernation", "Disables hibernation and deletes hiberfil.sys, freeing disk space equal to a large part of your RAM. Also turns off Fast Startup.",
    { risk: "moderate", verified: "powercfg /hibernate off; detection reads HibernateEnabled." },
    [cmd("powercfg /hibernate off", "powercfg /hibernate on", "(Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power').HibernateEnabled -eq 0")]),
  t("power.usb_suspend_ac", "Disable USB selective suspend when plugged in", "Keeps USB devices powered while on AC power. Can fix devices that disconnect or wake slowly.",
    { goals: ["gaming"], risk: "moderate" }, [powercfg(SUB.usb, "48e6b7a6-50f5-4782-a5d4-53bb8f07e226", 0, 1)]),
  t("power.min_processor_ac", "Keep the CPU at full speed when plugged in", "Sets the minimum processor state to 100% on AC power. Raises idle power and heat; the gain is small on modern CPUs.",
    { risk: "advanced", recommended: false }, [powercfg(SUB.proc, "893dee8e-2bef-41e0-89c6-b55d0929964c", 100, 5)]),
  t("power.wake_timers_ac", "Disable wake timers when plugged in", "Stops scheduled tasks such as updates from waking the PC from sleep while on AC power.",
    { goals: ["balanced", "work"] }, [powercfg(SUB.sleep, "bd3b718a-0680-4d9d-8ab2-e1d2b4ac806d", 0, 1)]),
  t("power.throttling_off", "Disable power throttling", "Stops Windows from running background apps in power-efficient mode (EcoQoS). Background work may finish faster but battery life drops.",
    { goals: ["ultra", "competitive"], risk: "moderate", reboot: "reboot", recommended: false, verified: "PowerThrottlingOff in Control\\Power\\PowerThrottling, as documented for EcoQoS testing." },
    [dword("HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling", "PowerThrottlingOff", 1)]),
  t("power.modern_standby_off", "Use classic sleep instead of Modern Standby", "Turns off Modern Standby (S0) so the PC uses S3 sleep. Only works when the firmware supports S3; otherwise sleep may become unavailable.",
    { risk: "advanced", reboot: "reboot", hw: { chassis: "laptop" }, verified: "PlatformAoAcOverride=0 as documented by Microsoft for disabling modern standby." },
    [dword("HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power", "PlatformAoAcOverride", 0)]),
  t("power.max_processor_dc", "Disable CPU boost on battery", "Caps the processor at 99% on battery, which turns off turbo boost. Laptops run cooler and last longer, with lower peak speed.",
    { goals: ["battery"], risk: "moderate", hw: { chassis: "laptop" }, recommended: false }, [powercfg(SUB.proc, "bc5038f7-23e0-4960-96da-33abaf5935ec", 99, 100, false)]),
  t("power.disk_never_ac", "Never turn off hard disks when plugged in", "Stops spinning hard disks from powering down on AC, avoiding spin-up delays.",
    { risk: "moderate", hw: { chassis: "desktop" }, recommended: false }, [powercfg(SUB.disk, "6738e2c4-e8a5-4a42-b16a-e040e769756e", 0, 1200)]),
];
