import { t, svc, task, powercfg, powerPlan, SUB } from "../lib.mjs";

export const category = "hardware";
const NV = "{B2FE1952-0186-46C3-BAEC-A80AA35AC5B8}";

export default [
  t("hw.amd_balanced_plan", "AMD Ryzen: use the Windows Balanced plan", "AMD recommends the standard Windows Balanced plan for Ryzen processors on Windows 10 1903 and later; the scheduler already handles core parking well. Revert returns to your previous plan.",
    { group: "powerPlan", hw: { cpu: "amd" }, recommended: false, goals: ["balanced"], verified: "AMD chipset driver release notes: Ryzen Balanced plan is no longer needed since Windows 10 1903." },
    [powerPlan("381b4222-f694-41f0-9685-ff5bb260df2e")]),
  t("hw.amd_ueip", "AMD: disable User Experience Program", "Disables the AMD User Experience Program launcher service installed with some Adrenalin versions. Skipped when not installed.",
    { hw: { gpu: "amd" }, risk: "moderate", tags: ["telemetry"] }, [svc("AUEPLauncher", "auto")]),
  t("hw.intel_lms", "Intel: disable Local Management Service", "Disables Intel's Local Management Service (part of Management Engine software), only used for business remote management (AMT). Skipped when not installed.",
    { hw: { cpu: "intel" }, risk: "moderate" }, [svc("LMS", "auto")]),
  t("hw.nvidia_telemetry_service", "NVIDIA: disable telemetry container", "Disables the NVIDIA Telemetry Container service used by older drivers. Skipped when not present.",
    { hw: { gpu: "nvidia" }, tags: ["telemetry"] }, [svc("NvTelemetryContainer", "auto")]),
  t("hw.nvidia_telemetry_tasks", "NVIDIA: disable crash report and update check tasks", "Disables NVIDIA's scheduled crash-report upload and daily driver update check tasks. Skipped when not present.",
    { hw: { gpu: "nvidia" }, tags: ["telemetry"], risk: "moderate" },
    [task(`\\NvTmRep_CrashReport1_${NV}`), task(`\\NvTmRep_CrashReport2_${NV}`), task(`\\NvTmRep_CrashReport3_${NV}`), task(`\\NvTmRep_CrashReport4_${NV}`), task(`\\NvDriverUpdateCheckDaily_${NV}`)]),
  t("hw.nvidia_frameview", "NVIDIA: disable FrameView SDK service", "Disables the FrameView SDK service, which is only needed for NVIDIA performance overlays and benchmarks. Skipped when not present.",
    { hw: { gpu: "nvidia" }, risk: "moderate" }, [svc("FvSvc", "manual")]),
  t("hw.laptop_wifi_dc", "Laptop: full Wi-Fi performance on battery", "Sets the wireless adapter to maximum performance on battery. Improves latency on battery at some cost to battery life.",
    { hw: { chassis: "laptop" }, risk: "moderate", recommended: false }, [powercfg(SUB.wifi, "12bbebe6-58d6-4636-95bb-3217ef867c1a", 0, 2, false)]),
  t("hw.laptop_battery_saver", "Laptop: battery saver at 30%", "Turns battery saver on automatically at 30% instead of 20%.",
    { hw: { chassis: "laptop" }, goals: ["balanced", "work", "battery"] }, [powercfg(SUB.saver, "e69653ca-cf7f-4f05-aa73-cb833fa90ad4", 30, 20, false)]),
  t("hw.laptop_lid_ac", "Laptop: do nothing when the lid closes on AC", "Closing the lid while plugged in no longer puts the laptop to sleep, useful with an external monitor.",
    { hw: { chassis: "laptop" }, risk: "moderate", recommended: false }, [powercfg(SUB.buttons, "5ca83367-6e45-459f-a27b-476b1d01c936", 0, 1)]),
  t("hw.laptop_standby_network", "Laptop: disconnect network in standby on battery", "Turns off network connectivity during Modern Standby on battery, reducing battery drain while asleep. Email and messages will not sync while asleep.",
    { hw: { chassis: "laptop" }, goals: ["balanced", "work", "battery"] }, [powercfg(SUB.none, "f15576e8-98b7-4186-b944-eafa664402d9", 0, 1, false)]),
  t("hw.desktop_sleep_ac", "Desktop: never sleep automatically", "The desktop no longer goes to sleep after inactivity. The display still turns off as configured.",
    { hw: { chassis: "desktop" }, risk: "moderate", recommended: false }, [powercfg(SUB.sleep, "29f6c1db-86da-48c5-9fdb-f2b67b1f44da", 0, 1800)]),
  t("hw.desktop_hybrid_sleep", "Desktop: disable hybrid sleep", "Sleep no longer also writes a hibernation file, so sleep is faster. If power is lost during sleep, open work is lost.",
    { hw: { chassis: "desktop" }, risk: "moderate", recommended: false }, [powercfg(SUB.sleep, "94ac6d29-73ce-41a6-809f-6363ba21b47e", 0, 1)]),
];
