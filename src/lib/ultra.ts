import type { Tweak, TweakState } from "./types";

/** What Ultra Performance changed, so Default can undo exactly that. */
export interface UltraRecord {
  ids: string[];
  /** Tweaks Lathe had on that an Ultra tweak of the same group took over from, such as another power plan. */
  replaced: string[];
}

type States = Record<string, TweakState>;
type Grouped = Pick<Tweak, "id" | "group">;

const on = (states: States, id: string) => states[id] === "applied" || states[id] === "partial";
const groupsOf = (ids: string[], tweaks: Grouped[]) => new Set(tweaks.filter((t) => t.group && ids.includes(t.id)).map((t) => t.group));

/** The record to keep when Ultra applies `ids`. A second run adds to the first. `recorded` lists the tweaks Lathe applied. */
export function ultraRecord(ids: string[], prev: UltraRecord | null, tweaks: Grouped[], states: States, recorded: string[]): UltraRecord {
  const mine = (prev?.ids ?? []).filter((id) => on(states, id));
  const all = [...new Set([...mine, ...ids])];
  const taken = groupsOf(ids, tweaks);
  const replaced = tweaks.filter((t) => t.group && taken.has(t.group) && !all.includes(t.id) && on(states, t.id) && recorded.includes(t.id)).map((t) => t.id);
  const kept = groupsOf(mine, tweaks);
  const before = tweaks.filter((t) => prev?.replaced.includes(t.id) && kept.has(t.group)).map((t) => t.id);
  return { ids: all, replaced: [...new Set([...before, ...replaced])] };
}

/** What Default reverts, and which replaced tweaks it turns back on. Leaves alone what was changed by hand since. */
export function defaultPlan(record: UltraRecord | null, tweaks: Grouped[], states: States) {
  const revert = (record?.ids ?? []).filter((id) => on(states, id));
  const groups = groupsOf(revert, tweaks);
  const apply = tweaks.filter((t) => record?.replaced.includes(t.id) && groups.has(t.group) && !on(states, t.id)).map((t) => t.id);
  return { apply, revert };
}
