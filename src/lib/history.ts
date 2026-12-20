import type { LogEntry, TweakState } from "./types";

export interface Batch {
  id: string;
  ts: string;
  applied: string[];
  reverted: string[];
  failed: string[];
}

/** Group batch-tagged log entries into batches, newest first (the log is newest first). */
export function batches(log: LogEntry[]): Batch[] {
  const out: Batch[] = [];
  const byId = new Map<string, Batch>();
  for (const e of log) {
    if (!e.batch || !["apply", "revert", "error"].includes(e.kind)) continue;
    let b = byId.get(e.batch);
    if (!b) {
      b = { id: e.batch, ts: e.ts, applied: [], reverted: [], failed: [] };
      byId.set(e.batch, b);
      out.push(b);
    }
    (e.kind === "apply" ? b.applied : e.kind === "revert" ? b.reverted : b.failed).push(e.target);
  }
  return out;
}

/**
 * What to apply and revert to get back to the state before `list[index]`.
 * Each tweak goes back to how it was before the first of these batches that
 * touched it; tweaks already in that state are left alone.
 */
export function rollbackPlan(list: Batch[], index: number, states: Record<string, TweakState>) {
  const want = new Map<string, "apply" | "revert">();
  for (let i = index; i >= 0; i--) {
    for (const id of list[i].applied) if (!want.has(id)) want.set(id, "revert");
    for (const id of list[i].reverted) if (!want.has(id)) want.set(id, "apply");
  }
  const on = (id: string) => states[id] === "applied" || states[id] === "partial";
  const apply: string[] = [];
  const revert: string[] = [];
  for (const [id, w] of want) {
    if (w === "revert" && on(id)) revert.push(id);
    if (w === "apply" && !on(id) && states[id] !== "unavailable") apply.push(id);
  }
  return { apply, revert };
}
