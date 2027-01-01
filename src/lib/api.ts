// Typed wrappers around Tauri commands. In a plain browser (vite dev without
// Tauri) a mock backend is used so the UI can be developed and screenshot.
import { Channel, invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AppEntry, AppInfo, AppUpdate, Siege, BatchResult, Benchmark, Change, GuardReport, LogEntry, NetEntry, Progress, Sample, ScanResult, StartupEntry, Tweak, TweakState, UpdateInfo } from "./types";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

type Args = Record<string, unknown>;

async function call<T>(cmd: string, args?: Args): Promise<T> {
  if (inTauri) return tauriInvoke<T>(cmd, args);
  const { mockInvoke } = await import("./mock");
  return mockInvoke(cmd, args ?? {}) as Promise<T>;
}

function channel<T>(onMessage: (m: T) => void): Channel<T> | { onmessage: (m: T) => void } {
  if (inTauri) {
    const c = new Channel<T>();
    c.onmessage = onMessage;
    return c;
  }
  return { onmessage: onMessage };
}

export const api = {
  appInfo: () => call<AppInfo>("app_info"),
  listTweaks: () => call<Tweak[]>("list_tweaks"),
  tweakStates: () => call<Record<string, TweakState>>("tweak_states"),
  planTweaks: (ids: string[]) => call<Record<string, Change[]>>("plan_tweaks", { ids }),
  applyTweaks: (ids: string[], opts: { dryRun: boolean; allowDangerous: boolean; restorePoint: boolean; batch?: string }, onProgress: (p: Progress) => void) =>
    call<BatchResult>("apply_tweaks", { ids, ...opts, onProgress: channel(onProgress) }),
  revertTweaks: (ids: string[], onProgress: (p: Progress) => void, batch?: string) => call<BatchResult>("revert_tweaks", { ids, batch, onProgress: channel(onProgress) }),
  changeLog: () => call<Record<string, { appliedAt: string }>>("change_log"),
  createRestorePoint: (description: string) => call<void>("create_restore_point", { description }),
  restartExplorer: () => call<void>("restart_explorer"),
  getSettings: () => call<Record<string, unknown>>("get_settings"),
  setSettings: (patch: Record<string, unknown>) => call<Record<string, unknown>>("set_settings", { patch }),
  unlockDanger: (phrase: string, unlock: boolean) => call<void>("unlock_danger", { phrase, unlock }),
  activityLog: (limit: number) => call<LogEntry[]>("activity_log", { limit }),
  networkLog: () => call<NetEntry[]>("network_log"),
  monitorSample: () => call<Sample>("monitor_sample"),
  cleanupScan: () => call<ScanResult[]>("cleanup_scan"),
  cleanupFiles: (id: string) => call<{ path: string; size: number }[]>("cleanup_files", { id }),
  cleanupRun: (ids: string[]) => call<{ deleted: number; freed: number; skipped: number }>("cleanup_run", { ids }),
  startupList: () => call<StartupEntry[]>("startup_list"),
  startupTasks: () => call<StartupEntry[]>("startup_tasks"),
  startupSet: (id: string, enabled: boolean) => call<void>("startup_set", { id, enabled }),
  benchRun: (label: string, onProgress: (p: number) => void) => call<Benchmark>("bench_run", { label, onProgress: channel(onProgress) }),
  benchList: () => call<Benchmark[]>("bench_list"),
  benchDelete: (ts: string) => call<void>("bench_delete", { ts }),
  listApps: () => call<AppEntry[]>("list_apps"),
  appsInstalled: () => call<string[]>("apps_installed"),
  appsUpdates: () => call<AppUpdate[]>("apps_updates"),
  siegeRead: () => call<Siege | null>("siege_read"),
  siegeApply: (changes: Record<string, string>) => call<void>("siege_apply", { changes }),
  siegeUndo: () => call<void>("siege_undo"),
  siegeLaunch: () => call<void>("siege_launch"),
  appsRun: (action: "install" | "update" | "uninstall", ids: string[], onProgress: (p: Progress) => void) =>
    call<BatchResult>("apps_run", { action, ids, onProgress: channel(onProgress) }),
  guardCheck: () => call<GuardReport>("guard_check"),
  guardSet: (enabled: boolean, mode: "auto" | "ask") => call<void>("guard_set", { enabled, mode }),
  gamesSync: () => call<void>("games_sync"),
  /** Runs when a game session or the tray changed tweaks or settings. */
  onChanged: (f: () => void) => { if (inTauri) void listen("changed", f); },
  scheduleSet: (enabled: boolean, frequency: string, time: string) => call<void>("schedule_set", { enabled, frequency, time }),
  setBackdrop: (kind: string, dark: boolean) => call<void>("set_backdrop", { kind, dark }),
  readTextFile: (path: string) => call<string>("read_text_file", { path }),
  writeTextFile: (path: string, contents: string) => call<void>("write_text_file", { path, contents }),
  galleryFetch: (url: string) => call<string>("gallery_fetch", { url }),
  updateCheck: () => call<UpdateInfo | null>("update_check"),
  updateInstall: (onProgress: (bytes: number) => void) => call<void>("update_install", { onProgress: channel(onProgress) }),
};

export const DANGER_PHRASE = "I understand the risks";
