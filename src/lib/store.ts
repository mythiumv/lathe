import { useSyncExternalStore } from "react";
import { api } from "./api";
import type { UltraRecord } from "./ultra";
import type { AppEntry, AppInfo, Tweak, TweakState, UpdateInfo, UpdateReport } from "./types";
import type { Theme } from "../theme/types";
import type { AnimationSetting } from "../theme/motion";

export type PageName =
  | "home" | "category" | "danger" | "wizard" | "cleanup" | "startup" | "monitor"
  | "benchmark" | "themes" | "settings" | "activity" | "network" | "apps" | "games";

export interface Page {
  name: PageName;
  arg?: string;
  focus?: string;
}

export interface Settings {
  applyMode: "instant" | "queue";
  dryRun: boolean;
  themeId: string;
  followSystem: boolean;
  darkThemeId: string;
  lightThemeId: string;
  animations: AnimationSetting;
  updates: "auto" | "manual" | "off";
  galleryEnabled: boolean;
  dangerUnlocked: boolean;
  restoreBeforeBatch: boolean;
  firstRunDone: boolean;
  sidebar: "theme" | "left" | "right" | "top";
  /** Width the user dragged the sidebar to; null uses the theme's width. */
  sidebarWidth: number | null;
  density: "theme" | "compact" | "comfortable";
  homeModules: string[];
  customThemes: Theme[];
  maintenance: { enabled: boolean; frequency: "daily" | "weekly"; time: string };
  maintenanceCategories: string[] | null;
  guard: { enabled: boolean; mode: "auto" | "ask" };
  /** Named sets of tweak IDs the user can switch between. */
  profiles: Profile[];
  activeProfile: string | null;
  /** Set by the backend while a linked game runs. */
  gameSession: { game: string; profile: string } | null;
  /** Set by the backend after a Windows update; null once dismissed. */
  updateReport: UpdateReport | null;
  /** Set while Ultra Performance is on. */
  ultra: UltraRecord | null;
}

export interface Profile {
  id: string;
  name: string;
  ids: string[];
  /** Curated app IDs installed when the profile was saved. */
  apps?: string[];
  /** File names of the games that turn the profile on, such as `game.exe`. */
  games?: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  applyMode: "queue",
  dryRun: false,
  themeId: "lathe",
  followSystem: false,
  darkThemeId: "lathe",
  lightThemeId: "lathe-light",
  animations: "system",
  updates: "auto",
  galleryEnabled: false,
  dangerUnlocked: false,
  restoreBeforeBatch: true,
  firstRunDone: false,
  sidebar: "theme",
  sidebarWidth: null,
  density: "theme",
  homeModules: ["overview", "dial", "wizard", "recent"],
  customThemes: [],
  maintenance: { enabled: false, frequency: "weekly", time: "12:00" },
  maintenanceCategories: null,
  guard: { enabled: false, mode: "ask" },
  profiles: [],
  activeProfile: null,
  gameSession: null,
  updateReport: null,
  ultra: null,
};

export interface Toast {
  id: number;
  kind: "info" | "success" | "error";
  text: string;
  action?: { label: string; run: () => void };
}

export interface Busy {
  label: string;
  done: number;
  total: number;
  current?: string;
  /** The Smart Optimize page shows this progress itself. */
  onWizard?: boolean;
}

export interface AppState {
  ready: boolean;
  info: AppInfo | null;
  tweaks: Tweak[];
  /** The curated app list, for showing names instead of winget IDs. */
  apps: AppEntry[];
  /** An update that was found and not dismissed yet. */
  update: UpdateInfo | null;
  states: Record<string, TweakState>;
  /** False until the first detection pass finishes. */
  statesReady: boolean;
  settings: Settings;
  pending: Record<string, "apply" | "revert">;
  busy: Busy | null;
  toasts: Toast[];
  page: Page;
  previewTheme: Theme | null;
  paletteOpen: boolean;
  error: string | null;
}

let state: AppState = {
  ready: false,
  info: null,
  tweaks: [],
  apps: [],
  update: null,
  states: {},
  statesReady: false,
  settings: DEFAULT_SETTINGS,
  pending: {},
  busy: null,
  toasts: [],
  page: { name: "home" },
  previewTheme: null,
  paletteOpen: false,
  error: null,
};

const listeners = new Set<() => void>();

export function getState() {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((l) => l());
}

export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(state),
  );
}

let toastId = 0;
export function toast(text: string, kind: Toast["kind"] = "info", action?: Toast["action"]) {
  const id = ++toastId;
  // Callers pass String(error); the "Error: " prefix adds nothing for the user.
  text = text.replace(/^Error: /, "");
  setState((s) => ({ toasts: [...s.toasts, { id, kind, text, action }] }));
  setTimeout(() => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), action ? 15000 : kind === "error" ? 8000 : 4000);
}

export function navigate(page: Page) {
  setState({ page, paletteOpen: false });
}

export async function saveSettings(patch: Partial<Settings>) {
  setState((s) => ({ settings: { ...s.settings, ...patch } }));
  await api.setSettings(patch as Record<string, unknown>);
}

export async function refreshStates() {
  const states = await api.tweakStates();
  setState({ states, statesReady: true });
}

/** Pick up what Windows, a game session or the tray changed. */
async function reload() {
  await refreshStates();
  const raw = await api.getSettings();
  setState((s) => ({ settings: { ...s.settings, ...(raw as Partial<Settings>) } }));
}

export async function load() {
  try {
    const [info, tweaks, apps, raw] = await Promise.all([api.appInfo(), api.listTweaks(), api.listApps(), api.getSettings()]);
    setState({ info, tweaks, apps, settings: { ...DEFAULT_SETTINGS, ...(raw as Partial<Settings>) }, ready: true });
    // The first look at the states also finds out whether Windows was updated.
    await reload();
    api.onChanged(() => void reload().catch((e) => toast(String(e), "error")));
  } catch (e) {
    setState({ error: String(e), ready: true });
  }
}

export const isApplied = (s: TweakState | undefined) => s === "applied";

/** Danger Zone tweaks are visible only when unlocked and never part of bulk flows. */
export const isDanger = (t: Tweak) => t.risk === "dangerous";

export function visible(t: Tweak) {
  return t.osOk;
}
