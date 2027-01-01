import type { Profile } from "./store";
import type { Tweak, TweakState } from "./types";

/**
 * What switching to a profile changes: apply its tweaks that are not applied,
 * and revert the previous profile's tweaks that the new one does not have.
 * Tweaks that belong to neither profile are left as they are.
 * Also lists the profile's apps that are not installed yet.
 * The tray and the command line use src-tauri/src/profiles.rs; keep the rules the same.
 */
export function switchPlan(target: string[], previous: string[] | null, states: Record<string, TweakState>, installedApps: string[] = [], targetApps: string[] = []) {
  const on = (id: string) => states[id] === "applied" || states[id] === "partial";
  const keep = new Set(target);
  return {
    apply: target.filter((id) => !on(id) && states[id] !== "unavailable" && id in states),
    revert: (previous ?? []).filter((id) => !keep.has(id) && on(id)),
    // Never uninstalls: profiles only add missing apps.
    installApps: targetApps.filter((id) => !installedApps.includes(id)),
  };
}

/** The file name of a picked program, and the other profile that already has it. */
export function pickGame(path: string, profiles: Profile[], editing: string | null) {
  const game = path.split(/[\\/]/).pop() ?? "";
  const taken = profiles.find((p) => p.id !== editing && p.games?.some((g) => g.toLowerCase() === game.toLowerCase()));
  return { game, taken };
}

/** How many of a profile's tweaks switch with a game. */
export function liveCount(ids: string[], tweaks: Pick<Tweak, "id" | "live">[]) {
  return tweaks.filter((t) => t.live && ids.includes(t.id)).length;
}
