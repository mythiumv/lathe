import { api } from "./api";
import { getState, refreshStates, setState, toast, saveSettings } from "./store";
import type { Tweak } from "./types";
import i18n from "../i18n";

const tr = (k: string, o?: Record<string, unknown>) => i18n.t(k, o ?? {}) as string;

/** Apply and revert in one batch with streamed progress. */
export async function runBatch(apply: string[], revert: string[], opts: { allowDangerous?: boolean; restorePoint?: boolean } = {}) {
  const s = getState();
  if (s.busy) return;
  const dryRun = s.settings.dryRun;
  // Dry run only simulates applies; reverts are not planned.
  const total = apply.length + (dryRun ? 0 : revert.length);
  if (!total) return;
  setState({ busy: { label: dryRun ? tr("busy.dryRun") : tr("busy.applying"), done: 0, total } });
  let failed: [string, string][] = [];
  try {
    if (apply.length) {
      const r = await api.applyTweaks(
        apply,
        { dryRun, allowDangerous: !!opts.allowDangerous, restorePoint: !!opts.restorePoint && !dryRun },
        (p) => setState((st) => ({ busy: st.busy && { ...st.busy, done: p.index + 1, current: p.id } })),
      );
      failed = failed.concat(r.failed);
      if (r.restorePoint) toast(tr("toast.restoreCreated"), "success");
      if (r.restorePointError) toast(tr("toast.restoreSkipped", { error: r.restorePointError }), "error");
    }
    if (revert.length && !dryRun) {
      const r = await api.revertTweaks(revert, (p) =>
        setState((st) => ({ busy: st.busy && { ...st.busy, done: apply.length + p.index + 1, current: p.id } })),
      );
      failed = failed.concat(r.failed);
    }
    const ok = total - failed.length;
    if (dryRun) toast(tr("toast.dryRunDone", { count: apply.length }), "info");
    else if (failed.length) toast(tr("toast.partial", { ok, failed: failed.length, first: `${tr(`tweak:${failed[0][0]}.name`)}: ${failed[0][1]}` }), "error");
    else toast(tr("toast.applied", { count: ok }), "success");
  } catch (e) {
    toast(String(e), "error");
  } finally {
    // A dry run keeps the queue, so the same plan can be applied for real afterwards.
    setState((st) => {
      if (dryRun) return { busy: null };
      const pending = { ...st.pending };
      for (const id of [...apply, ...revert]) if (!failed.some(([f]) => f === id)) delete pending[id];
      return { busy: null, pending };
    });
    await refreshStates();
  }
}

/** Toggle handler honouring Instant vs Queue mode. */
export function toggleTweak(t: Tweak) {
  const s = getState();
  const applied = s.states[t.id] === "applied" || s.states[t.id] === "partial";
  const want: "apply" | "revert" = applied ? "revert" : "apply";
  if (t.risk === "dangerous" && !s.settings.dangerUnlocked) {
    toast(tr("danger.lockedToast"), "error");
    return;
  }
  if (s.settings.applyMode === "instant") {
    void runBatch(want === "apply" ? [t.id] : [], want === "revert" ? [t.id] : [], { allowDangerous: t.risk === "dangerous" });
    return;
  }
  setState((st) => {
    const pending = { ...st.pending };
    if (pending[t.id]) delete pending[t.id];
    else pending[t.id] = want;
    return { pending };
  });
}

export function queue(ids: string[]) {
  setState((st) => {
    const pending = { ...st.pending };
    for (const id of ids) if (st.states[id] !== "applied") pending[id] = "apply";
    return { pending };
  });
}

export async function applyPending() {
  const { pending, settings } = getState();
  const apply = Object.keys(pending).filter((k) => pending[k] === "apply");
  const revert = Object.keys(pending).filter((k) => pending[k] === "revert");
  const hasDanger = apply.some((id) => getState().tweaks.find((t) => t.id === id)?.risk === "dangerous");
  await runBatch(apply, revert, { restorePoint: settings.restoreBeforeBatch && apply.length > 0, allowDangerous: hasDanger });
}

export async function createRestorePoint() {
  setState({ busy: { label: tr("busy.restore"), done: 0, total: 1 } });
  try {
    await api.createRestorePoint("Lathe: manual restore point");
    toast(tr("toast.restoreCreated"), "success");
  } catch (e) {
    toast(tr("toast.restoreFailed", { error: String(e) }), "error");
  } finally {
    setState({ busy: null });
  }
  await saveSettings({ firstRunDone: true });
}

/** Safe-rated, compatible, recommended tweaks of a category (never Danger Zone). */
export function recommendedIn(category: string) {
  const s = getState();
  return s.tweaks.filter((t) => t.category === category && t.risk === "safe" && t.recommended && t.osOk && t.hwOk && s.states[t.id] === "notapplied");
}
