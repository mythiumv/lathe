// Browser-only mock backend for UI development. Never bundled into the
// Tauri code path (loaded with a dynamic import only when Tauri is absent).
import catalog from "../../src-tauri/catalog/catalog.json";
import apps from "../../src-tauri/catalog/apps.json";
import type { Tweak, TweakState } from "./types";

const applied = new Set<string>(["privacy.advertising_id", "explorer.show_extensions", "privacy.bing_search", "debloat.widgets", "gaming.game_mode"]);
// Tweaks Lathe has a record for. One of them is not applied, as if Windows Update had reset it.
const recorded = new Set<string>([...applied, "privacy.activity_history"]);
const installedApps = new Set<string>(["Mozilla.Firefox", "Microsoft.VisualStudioCode"]);
let settings: Record<string, unknown> = { firstRunDone: true, updateReport: { from: "26100.2454", to: "26100.2605", changes: [{ id: "privacy.activity_history", was: true }, { id: "taskbar.hide_copilot", was: true }, { id: "gaming.game_mode", was: false }] } };
const log: Record<string, unknown>[] = [{ ts: new Date().toISOString(), kind: "apply", target: "privacy.advertising_id", message: "applied" }];
const record = (kind: string, target: string, batch: string) => log.unshift({ ts: new Date().toISOString(), kind, target, message: kind === "apply" ? "applied" : "reverted to recorded state", batch });
const siege: Record<string, string> = { NVReflex: "1", VSync: "1", FPSLimit: "0", RefreshRate: "165", OverallQualityLevelName: "Custom", Lighting: "1", Shadow: "2", Reflection: "1", AO: "1", LensEffects: "1", DOF: "0" };
let siegeUndo: Record<string, string> = {};
const siegeRun = (ts: string, avg: number, VSync: string) => ({ ts, avg, min: avg * 0.7, max: avg * 1.3, cpuMs: 3.1, gpuMs: 4.4, settings: { VSync, "Shadow Quality": "Very High" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const hardware = {
  osName: "Windows 11", displayVersion: "24H2", build: 26100, ubr: 2605, isWin11: true,
  cpuName: "AMD Ryzen 7 7800X3D 8-Core Processor", cpuVendor: "amd", cores: 8, threads: 16, hybrid: false,
  gpus: [{ name: "NVIDIA GeForce RTX 4070", vendor: "nvidia" }], ramBytes: 34359738368,
  disks: [{ model: "Samsung SSD 990 PRO 2TB", kind: "NVMe SSD", size: 2000398934016 }], laptop: false, hasBattery: false,
};

export async function mockInvoke(cmd: string, a: Record<string, any>): Promise<unknown> {
  await sleep(60);
  const progress = async (ids: string[], fn: (id: string) => void) => {
    for (const [index, id] of ids.entries()) {
      await sleep(120);
      fn(id);
      a.onProgress?.onmessage?.({ index, total: ids.length, id, ok: true, error: null });
    }
    return { ok: ids, failed: [], restorePoint: null };
  };
  switch (cmd) {
    case "app_info": return { version: "0.1.0", portable: false, admin: true, dataDir: "C:\\Users\\you\\AppData\\Roaming\\Lathe", hardware };
    case "list_tweaks": return (catalog as Omit<Tweak, "osOk" | "hwOk">[]).map((t) => ({ ...t, osOk: t.os.win11 && (t.os.maxBuild ?? 1e9) >= 26100 && (t.os.minBuild ?? 0) <= 26100, live: t.reboot === "none" && ["gaming", "power", "performance", "privacy"].includes(t.category), hwOk: !t.hw || ((!t.hw.cpu || t.hw.cpu === "amd") && (!t.hw.gpu || t.hw.gpu === "nvidia") && (!t.hw.chassis || t.hw.chassis === "desktop")) }));
    case "tweak_states": return Object.fromEntries((catalog as Tweak[]).map((t) => [t.id, (applied.has(t.id) ? "applied" : "notapplied") as TweakState]));
    case "plan_tweaks": return Object.fromEntries((a.ids as string[]).map((id) => [id, (catalog as Tweak[]).find((t) => t.id === id)!.actions.map((x: any) => ({ target: x.path ? `${x.path}\\${x.name}` : x.name ?? x.package ?? "PowerShell", from: "(not set)", to: x.set ? `${x.set.kind} ${x.set.value}` : x.start ?? "Disabled" }))]));
    case "apply_tweaks": { const b = a.batch ?? new Date().toISOString(); return progress(a.ids, (id) => { if (!a.dryRun) { applied.add(id); recorded.add(id); record("apply", id, b); } }); }
    case "revert_tweaks": { const b = a.batch ?? new Date().toISOString(); return progress(a.ids, (id) => { applied.delete(id); recorded.delete(id); record("revert", id, b); }); }
    case "change_log": return Object.fromEntries([...recorded].map((id) => [id, { appliedAt: new Date().toISOString() }]));
    case "list_apps": return apps;
    case "apps_installed": return [...installedApps];
    case "siege_read": return { values: { ...siege }, running: false, undo: Object.keys(siegeUndo).length, reports: [siegeRun("2026-10-03T05:16:14", 228, "Off"), siegeRun("2026-10-03T05:02:40", 165, "On"), siegeRun("2026-10-01T19:20:05", 163, "On")] };
    case "siege_apply": for (const k of Object.keys(a.changes)) siegeUndo[k] ??= siege[k]; Object.assign(siege, a.changes); return null;
    case "siege_undo": Object.assign(siege, siegeUndo); siegeUndo = {}; return null;
    case "siege_launch": return null;
    case "apps_updates": await sleep(800); return installedApps.has("Mozilla.Firefox") ? [{ id: "Mozilla.Firefox", from: "145.0", to: "146.0.1" }] : [];
    case "apps_run": {
      const b = new Date().toISOString();
      return progress(a.ids, (id) => {
        if (a.action === "install") installedApps.add(id);
        if (a.action === "uninstall") installedApps.delete(id);
        log.unshift({ ts: new Date().toISOString(), kind: "app", target: id, message: `${a.action}: done`, batch: b });
      });
    }
    case "guard_check": {
      const reset = [...recorded].filter((id) => !applied.has(id));
      const auto = (settings.guard as { mode?: string } | undefined)?.mode === "auto";
      if (auto) reset.forEach((id) => { applied.add(id); record("apply", id, new Date().toISOString()); });
      return { reset, reapplied: auto ? reset : [], failed: [], skippedDanger: [], osChanged: false };
    }
    case "guard_set": settings.guard = { enabled: a.enabled, mode: a.mode }; return null;
    case "games_sync": return null;
    case "restart_explorer": return null;
    case "get_settings": return settings;
    case "set_settings": settings = { ...settings, ...a.patch }; return settings;
    case "unlock_danger": if (a.unlock && a.phrase !== "I understand the risks") throw "Confirmation phrase does not match."; settings.dangerUnlocked = a.unlock; return null;
    case "activity_log": return log.slice(0, a.limit ?? 500);
    case "network_log": return [];
    case "monitor_sample": {
      const t = Date.now() / 1000;
      return { cpu: 18 + 10 * Math.sin(t / 3), cores: Array.from({ length: 16 }, (_, i) => 10 + 30 * Math.abs(Math.sin(t / 4 + i))), memUsed: 12.4e9 + 4e8 * Math.sin(t), memTotal: 34.3e9, diskRead: 2e6 * Math.abs(Math.sin(t)), diskWrite: 6e5, netRx: 1.2e5, netTx: 3e4, gpuName: "NVIDIA GeForce RTX 4070", gpuUtil: Math.round(8 + 6 * Math.sin(t / 2)), gpuTemp: 41, gpuMemUsed: 1.9e9, gpuMemTotal: 12.8e9, acpiTemp: null, processes: 231, intervalMs: 1000, topCpu: [["firefox", 14, 6.2, 2.1e9], ["Discord", 6, 2.4, 6.1e8], ["dwm", 1, 1.1, 1.4e8]].map(([name, count, cpu, mem]) => ({ name, count, cpu, mem })), topMem: [["firefox", 14, 6.2, 2.1e9], ["Code", 11, 0.8, 1.3e9], ["Discord", 6, 2.4, 6.1e8]].map(([name, count, cpu, mem]) => ({ name, count, cpu, mem })) };
    }
    case "cleanup_scan": return ["userTemp", "systemTemp", "thumbnails", "updateDownloads", "deliveryOptimization", "crashDumps", "errorReports", "windowsLogs", "directxShaders", "gpuShaders", "edgeCache", "chromeCache", "firefoxCache", "recycleBin"].map((id, i) => ({ id, safe: i < 10 && i !== 7, minAgeHours: i < 2 ? 24 : 0, files: 40 * (i + 1), bytes: (i + 1) * 37e6, roots: ["C:\\Example"] }));
    case "cleanup_files": return Array.from({ length: 40 }, (_, i) => ({ path: `C:\\Users\\you\\AppData\\Local\\Temp\\file${i}.tmp`, size: 1024 * (i + 1) }));
    case "cleanup_run": return { deleted: 120, freed: 2.1e8, skipped: 3 };
    case "startup_list": return [
      { id: "1", name: "Discord", command: "C:\\Users\\you\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe", source: "runKey", location: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", enabled: true, impact: "medium" },
      { id: "2", name: "Steam", command: "\"C:\\Program Files (x86)\\Steam\\steam.exe\" -silent", source: "runKey", location: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", enabled: false, impact: "low" },
    ];
    case "startup_tasks": await sleep(800); return [
      { id: "task|\\Updater Logon", name: "Updater Logon", command: "C:\\Program Files\\Example\\updater.exe", source: "task", location: "\\Updater Logon", enabled: true, impact: "low" },
    ];
    case "startup_set": return null;
    case "bench_run": for (let p = 0; p <= 100; p += 20) { await sleep(150); a.onProgress?.onmessage?.(p); } { const j = (v: number) => v * (0.85 + Math.random() * 0.3); return { ts: new Date().toISOString(), label: a.label, bootMs: j(14200), idleRamBytes: j(5.1e9), processes: Math.round(j(212)), services: Math.round(j(98)), backgroundCpu: j(2.4), diskLatencyMs: j(0.42), startupItems: 6 }; }
    case "bench_list": return [];
    case "update_check": return null;
    default: return null;
  }
}
