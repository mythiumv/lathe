import { api } from "./api";
import { getState, refreshStates, setState, toast, saveSettings } from "./store";
import type { Tweak } from "./types";
import { itemName } from "./apps";
import i18n from "../i18n";

const tr = (k: string, o?: Record<string, unknown>) => i18n.t(k, o ?? {}) as string;

const REBOOT_ORDER: Tweak["reboot"][] = ["none", "explorer", "signout", "reboot"];

/** The strongest restart any of these tweaks needs: a restart covers a sign-out, which covers Explorer. */
export function strongestReboot(tweaks: Pick<Tweak, "reboot">[]): Tweak["reboot"] {
  return tweaks.reduce<Tweak["reboot"]>((m, t) => (REBOOT_ORDER.indexOf(t.reboot) > REBOOT_ORDER.indexOf(m) ? t.reboot : m), "none");
}

export async function restartExplorer() {
  try {
    await api.restartExplorer();
    toast(tr("toast.explorerRestarted"), "success");
  } catch (e) {
    toast(String(e), "error");
  }
}

/** After a batch, say what restart its changes still need; offer to restart Explorer when that is all. */
function finishNote(ids: string[]) {
  const need = strongestReboot(getState().tweaks.filter((t) => ids.includes(t.id)));
  if (need === "explorer") return { note: "", action: { label: tr("wizard.restartExplorer"), run: () => void restartExplorer() } };
  return { note: need === "none" ? "" : `\n${tr(`wizard.finish.${need}`)}`, action: undefined };
}

/** Apply and revert in one batch with streamed progress. Resolves to true when a real run went through, even if single tweaks failed. */
export async function runBatch(apply: string[], revert: string[], opts: { allowDangerous?: boolean; restorePoint?: boolean } = {}): Promise<boolean> {
  const s = getState();
  if (s.busy) return false;
  const dryRun = s.settings.dryRun;
  // Dry run only simulates applies; reverts are not planned.
  const total = apply.length + (dryRun ? 0 : revert.length);
  if (!total) return false;
  setState({ busy: { label: dryRun ? tr("busy.dryRun") : tr("busy.applying"), done: 0, total } });
  let failed: [string, string][] = [];
  // Only what is known to have worked leaves the queue, also when a call throws halfway.
  const done: string[] = [];
  let ran = false;
  // One ID for the whole batch, so the history shows applies and reverts together.
  const batch = new Date().toISOString();
  try {
    if (apply.length) {
      const r = await api.applyTweaks(
        apply,
        { dryRun, allowDangerous: !!opts.allowDangerous, restorePoint: !!opts.restorePoint && !dryRun, batch },
        (p) => setState((st) => ({ busy: st.busy && { ...st.busy, done: p.index + 1, current: p.id } })),
      );
      failed = failed.concat(r.failed);
      done.push(...r.ok);
      if (r.restorePoint) toast(tr("toast.restoreCreated"), "success");
      if (r.restorePointError) toast(tr("toast.restoreSkipped", { error: r.restorePointError }), "error");
    }
    if (revert.length && !dryRun) {
      const r = await api.revertTweaks(revert, (p) =>
        setState((st) => ({ busy: st.busy && { ...st.busy, done: apply.length + p.index + 1, current: p.id } })),
        batch,
      );
      failed = failed.concat(r.failed);
      done.push(...r.ok);
    }
    ran = !dryRun;
    const ok = total - failed.length;
    const { note, action } = finishNote(done);
    if (dryRun) toast(tr("toast.dryRunDone", { count: apply.length }), "info");
    else if (failed.length) toast(tr("toast.partial", { ok, failed: failed.length, first: `${itemName(failed[0][0])}: ${failed[0][1]}` }) + (ok ? note : ""), "error", ok ? action : undefined);
    else toast(tr(apply.length ? "toast.applied" : "toast.reverted", { count: ok }) + note, "success", action);
  } catch (e) {
    toast(String(e), "error");
  } finally {
    // A dry run keeps the queue, so the same plan can be applied for real afterwards.
    setState((st) => {
      if (dryRun) return { busy: null };
      const pending = { ...st.pending };
      for (const id of done) delete pending[id];
      return { busy: null, pending };
    });
    await refreshStates();
  }
  return ran;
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
    else {
      pending[t.id] = want;
      // Only one tweak of a group can be on, so the last one picked wins.
      if (want === "apply" && t.group) for (const o of st.tweaks) if (o.group === t.group && o.id !== t.id && pending[o.id] === "apply") delete pending[o.id];
    }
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

/** Run one winget action over curated apps with progress. Returns the refreshed installed list (null when it could not be read). */
export async function runApps(action: "install" | "update" | "uninstall", ids: string[]): Promise<string[] | null> {
  if (getState().busy || !ids.length) return null;
  if (getState().settings.dryRun) {
    toast(tr("toast.appsDryRun", { count: ids.length }), "info");
    return null;
  }
  setState({ busy: { label: tr(`busy.apps.${action}`), done: 0, total: ids.length } });
  try {
    const r = await api.appsRun(action, ids, (p) => setState((st) => ({ busy: st.busy && { ...st.busy, done: p.index + 1, current: p.id } })));
    if (r.failed.length) toast(tr("toast.appsPartial", { ok: r.ok.length, failed: r.failed.length, first: `${itemName(r.failed[0][0])}: ${r.failed[0][1]}` }), "error");
    else toast(tr("toast.appsDone", { count: r.ok.length }), "success");
  } catch (e) {
    toast(String(e), "error");
  } finally {
    setState({ busy: null });
  }
  return api.appsInstalled().catch(() => null);
}
