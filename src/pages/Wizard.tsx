import { AnimatePresence, motion } from "motion/react";
import { BatteryCharging, Check, Crosshair, Gamepad2, Briefcase, Lock, Radio, RotateCcw, Scale, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { pageVariants, useMotion } from "../theme/motion";
import { Dialog, RiskBadge } from "../components/ui";
import { EMPTY_FILTERS, RebootIcon, useFiltered } from "../components/TweakList";
import { CATEGORIES } from "../lib/categories";
import { api } from "../lib/api";
import { bytes } from "../lib/format";
import { getState, navigate, refreshStates, saveSettings, setState, toast, useApp } from "../lib/store";
import { restartExplorer, runBatch, strongestReboot } from "../lib/actions";
import { defaultPlan, ultraRecord } from "../lib/ultra";
import type { Change, Tweak } from "../lib/types";

type Goal = "gaming" | "work" | "privacy" | "balanced" | "competitive" | "streaming" | "battery" | "ultra";
const GOALS: { id: Goal; icon: typeof Lock }[] = [
  { id: "balanced", icon: Scale },
  { id: "gaming", icon: Gamepad2 },
  { id: "competitive", icon: Crosshair },
  { id: "streaming", icon: Radio },
  { id: "work", icon: Briefcase },
  { id: "privacy", icon: Lock },
  { id: "battery", icon: BatteryCharging },
  { id: "ultra", icon: Zap },
];

/**
 * Recommendation rule: compatible, never dangerous, tagged for the goal, and
 * either Safe or Moderate when explicitly tagged for that goal. Hardware-specific
 * items only appear when the hardware matches. Tweaks that replace each other,
 * such as power plans, are never offered together: the first that fits wins.
 */
export function recommend(tweaks: Tweak[], states: Record<string, string>, goal: Goal) {
  const fits = tweaks.filter((t) => t.risk !== "dangerous" && t.risk !== "advanced" && t.osOk && t.hwOk && t.goals.includes(goal));
  return fits.filter((t) => states[t.id] === "notapplied" && (!t.group || fits.find((o) => o.group === t.group) === t));
}

export function Wizard() {
  const { t } = useTranslation();
  const { profile, still, page: transition } = useMotion();
  const v = pageVariants(profile.transition, still);
  const dryRun = useApp((s) => s.settings.dryRun);
  const info = useApp((s) => s.info)!;
  const tweaks = useApp((s) => s.tweaks);
  const states = useApp((s) => s.states);
  const statesReady = useApp((s) => s.statesReady);
  const ultra = useApp((s) => s.settings.ultra);
  const busy = useApp((s) => !!s.busy);
  const [confirmDefault, setConfirmDefault] = useState(false);
  const back = useMemo(() => defaultPlan(ultra, tweaks, states), [ultra, tweaks, states]);
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal>("balanced");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [plan, setPlan] = useState<Record<string, Change[]>>({});
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<{ ok: number; failed: number; dryRun?: boolean; reboot?: Tweak["reboot"] } | null>(null);
  const list = useMemo(() => recommend(tweaks, states, goal), [tweaks, states, goal]);
  const [query, setQuery] = useState("");
  const shown = useFiltered(list, { ...EMPTY_FILTERS, query, showIncompatible: true });
  const groups = useMemo(
    () => CATEGORIES.map((c) => ({ id: c.id, icon: c.icon, items: shown.filter((x) => x.category === c.id) })).filter((g) => g.items.length),
    [shown],
  );
  const reboot = strongestReboot(list.filter((x) => picked.has(x.id)));
  const toggleAll = (ids: string[], on: boolean) =>
    setPicked((p) => { const n = new Set(p); for (const id of ids) if (on) n.add(id); else n.delete(id); return n; });
  const hw = info.hardware;
  const steps = ["detect", "goal", "review", "apply"];

  const toReview = async () => {
    setPicked(new Set(list.map((x) => x.id)));
    setQuery("");
    setStep(2);
    setPlan({});
    try {
      setPlan(await api.planTweaks(list.map((x) => x.id)));
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const apply = async () => {
    const ids = [...picked];
    setStep(3);
    setProgress({ done: 0, total: ids.length });
    setState({ busy: { label: t(dryRun ? "busy.dryRun" : "wizard.applying"), done: 0, total: ids.length, onWizard: true } });
    try {
      const record = goal === "ultra" && !dryRun ? ultraRecord(ids, ultra, tweaks, states, Object.keys(await api.changeLog())) : null;
      // Saved first, so Default still works if Lathe or the PC stops halfway.
      if (record) await saveSettings({ ultra: record });
      const r = await api.applyTweaks(ids, { dryRun, allowDangerous: false, restorePoint: !dryRun }, (p) => {
        setProgress({ done: p.index + 1, total: ids.length });
        setState((s) => ({ busy: s.busy && { ...s.busy, done: p.index + 1, current: p.id } }));
      });
      const failed = new Set(r.failed.map(([id]) => id));
      if (record && failed.size) await saveSettings({ ultra: { ...record, ids: record.ids.filter((id) => !failed.has(id)) } });
      setResult({ ok: r.ok.length, failed: r.failed.length, dryRun, reboot: strongestReboot(tweaks.filter((x) => r.ok.includes(x.id))) });
      if (r.restorePointError) toast(t("toast.restoreSkipped", { error: r.restorePointError }), "error");
      if (r.failed.length) toast(r.failed.map(([id, e]) => `${t(`tweak:${id}.name`)}: ${e}`).join("\n"), "error");
    } catch (e) {
      toast(String(e), "error");
      setResult({ ok: 0, failed: ids.length });
    } finally {
      setState({ busy: null });
      await refreshStates();
    }
  };
  const toDefault = async () => {
    setConfirmDefault(false);
    if (!(await runBatch(back.apply, back.revert))) return;
    // What could not be reverted stays on record, so Default can be tried again.
    const left = defaultPlan(ultra, getState().tweaks, getState().states).revert;
    await saveSettings({ ultra: left.length && ultra ? { ...ultra, ids: left } : null });
  };

  return (
    <>
      <PageHeader title={t("wizard.title")} lead={t("wizard.lead")}>
        <ol className="steps" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {steps.map((s, i) => (
            <li key={s} className="step" data-active={i === step} data-done={i < step || (i === 3 && !!result)}>
              <b>{i < step || (i === 3 && result) ? <Check size={14} /> : i + 1}</b> {t(`wizard.step.${s}`)}
            </li>
          ))}
        </ol>
      </PageHeader>
      <AnimatePresence mode="wait">
        <motion.section key={step} initial={v.initial} animate={v.animate} exit={v.exit} transition={transition} style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 4)" }}>
          {step === 0 && (
            <>
              <div className="panel">
                <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "calc(var(--s) * 4)" }}>
                  {[
                    [t("hw.windows"), t("hw.build", { name: hw.osName, version: hw.displayVersion, build: hw.build, ubr: hw.ubr })],
                    [t("hw.cpu"), hw.cpuName],
                    [t("hw.gpu"), hw.gpus.map((g) => g.name).join(", ")],
                    [t("hw.ram"), bytes(hw.ramBytes, 0)],
                    [t("hw.device"), hw.laptop ? t("hw.laptop") : t("hw.desktop")],
                  ].map(([k, v]) => (
                    <div key={k}><dt className="faint" style={{ fontSize: "0.8rem", fontWeight: 600 }}>{k}</dt><dd style={{ margin: 0 }}>{v}</dd></div>
                  ))}
                </dl>
              </div>
              <p className="muted" style={{ fontSize: "0.88rem" }}>{t("wizard.benchFirst")}</p>
              <div className="row">
                <button className="btn primary" onClick={() => setStep(1)}>{t("wizard.next")}</button>
                <button className="btn ghost" onClick={() => navigate({ name: "benchmark" })}>{t("wizard.benchFirstBtn")}</button>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <div className="grid goals" role="radiogroup" aria-label={t("wizard.step.goal")}>
                {GOALS.filter((g) => g.id !== "battery" || hw.laptop).map((g) => (
                  <button key={g.id} role="radio" aria-checked={goal === g.id} aria-pressed={goal === g.id} className="panel goal" onClick={() => setGoal(g.id)}>
                    <g.icon size={22} color="var(--c-accent)" />
                    <h3>{t(`wizard.goal.${g.id}`)}</h3>
                    <p className="muted" style={{ fontSize: "0.88rem" }}>{t(`wizard.goal.${g.id}.desc`)}</p>
                    <span className="goal-count">{t("wizard.goalCount", { count: recommend(tweaks, states, g.id).length })}</span>
                  </button>
                ))}
              </div>
              <div className="panel row">
                <RotateCcw size={22} color="var(--c-accent)" />
                <div className="grow">
                  <h3>{t("wizard.default")}</h3>
                  <p className="muted" style={{ fontSize: "0.88rem" }}>{t(!back.revert.length ? "wizard.default.off" : dryRun ? "wizard.default.dryRun" : "wizard.default.desc")}</p>
                </div>
                <button className="btn" disabled={!back.revert.length || dryRun || busy} onClick={() => setConfirmDefault(true)}>{t("wizard.default.button")}</button>
              </div>
              <p className="faint" style={{ fontSize: "0.85rem" }}>{t("wizard.noDanger")}</p>
              <div className="row">
                <button className="btn ghost" onClick={() => setStep(0)}>{t("wizard.back")}</button>
                <button className="btn primary" disabled={!statesReady} onClick={() => void toReview()}>{t("wizard.next")}</button>
              </div>
            </>
          )}
          {step === 2 && (
            <>
              {list.length === 0 ? (
                <div className="panel empty">{t("wizard.none")}</div>
              ) : (
                <div className="panel flush">
                  <div className="row spread muted" style={{ padding: "calc(var(--s) * 3) calc(var(--s) * 5)" }}>
                    <span>{t("wizard.selected", { count: picked.size, total: list.length })}</span>
                    <input className="input grow" style={{ maxWidth: 320, marginInlineStart: "auto" }} placeholder={t("filter.search")} aria-label={t("filter.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
                    <button className="btn ghost small" onClick={() => setPicked(picked.size === list.length ? new Set() : new Set(list.map((x) => x.id)))}>
                      {t(picked.size === list.length ? "wizard.selectNone" : "wizard.selectAll")}
                    </button>
                  </div>
                  {groups.length === 0 && <div className="empty muted">{t("wizard.noMatch")}</div>}
                  {groups.map((g) => {
                    const on = g.items.filter((x) => picked.has(x.id)).length;
                    return (
                    <div key={g.id} role="group" aria-label={t(`cat.${g.id}`)}>
                      <div className="wizard-group">
                        <g.icon size={16} />
                        <span className="grow">{t(`cat.${g.id}`)}</span>
                        <span className="faint">{on}/{g.items.length}</span>
                        <button className="btn ghost small" onClick={() => toggleAll(g.items.map((x) => x.id), on < g.items.length)}>
                          {t(on < g.items.length ? "wizard.selectAll" : "wizard.selectNone")}
                        </button>
                      </div>
                  {g.items.map((x) => (
                    <label key={x.id} className="tweak" style={{ display: "flex", gap: "calc(var(--s) * 3)", padding: "calc(var(--s) * 3) calc(var(--s) * 5)", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        className="check"
                        checked={picked.has(x.id)}
                        onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })}
                      />
                      <div className="grow">
                        <div className="row">
                          <span className="tweak-title">{t(`tweak:${x.id}.name`)}</span>
                          <RiskBadge risk={x.risk} />
                          {x.reboot !== "none" && <span className="meta-item faint" style={{ fontSize: "0.78rem" }}><RebootIcon kind={x.reboot} /> {t(`reboot.${x.reboot}`)}</span>}
                        </div>
                        <div className="tweak-desc">{t(`tweak:${x.id}.desc`)}</div>
                        {x.hw && <div className="faint" style={{ fontSize: "0.8rem" }}>{t("wizard.why", { reason: t("wizard.reason.hw") })}</div>}
                        {(plan[x.id] ?? []).map((c, i) => (
                          <div key={i} className="change-line">{c.target}: {c.from} → {c.to}</div>
                        ))}
                      </div>
                    </label>
                  ))}
                    </div>
                    );
                  })}
                </div>
              )}
              <div className="sticky-actions">
                <span className="muted grow">
                  {t("wizard.selected", { count: picked.size, total: list.length })}
                  {reboot !== "none" && <> · <RebootIcon kind={reboot} /> {t(`wizard.after.${reboot}`)}</>}
                </span>
                <button className="btn ghost" onClick={() => setStep(1)}>{t("wizard.back")}</button>
                <button className="btn primary" disabled={!picked.size} onClick={() => void apply()}>{t(dryRun ? "wizard.applyDry" : "wizard.apply")}</button>
              </div>
            </>
          )}
          {step === 3 && (
            <div className="panel" style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 4)" }}>
              {!result ? (
                <>
                  <h2>{t("wizard.applying")}</h2>
                  <div className="progress"><motion.div animate={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} /></div>
                  <span className="muted">{t("busy.progress", progress)}</span>
                </>
              ) : (
                <>
                  <h2>{t("wizard.done")}</h2>
                  <p>{t(result.dryRun ? "wizard.doneDry" : "wizard.doneBody", { ok: result.ok })}</p>
                  {result.failed > 0 && <p style={{ color: "var(--c-danger)" }}>{t("wizard.doneFailed", { count: result.failed })}</p>}
                  {!result.dryRun && result.reboot && result.reboot !== "none" && (
                    <p className="row" style={{ gap: 8 }}><RebootIcon kind={result.reboot} /> {t(`wizard.finish.${result.reboot}`)}</p>
                  )}
                  {!result.dryRun && result.reboot === "explorer" && (
                    <div><button className="btn" onClick={() => void restartExplorer()}>{t("wizard.restartExplorer")}</button></div>
                  )}
                  <p className="muted">{t("wizard.benchHint")}</p>
                  <div className="row">
                    <button className="btn primary" onClick={() => navigate({ name: "benchmark" })}>{t("wizard.bench")}</button>
                    <button className="btn ghost" onClick={() => { setResult(null); setStep(0); }}>{t("common.close")}</button>
                  </div>
                </>
              )}
            </div>
          )}
        </motion.section>
      </AnimatePresence>
      <Dialog
        open={confirmDefault}
        onClose={() => setConfirmDefault(false)}
        title={t("wizard.default.title")}
        footer={<><button className="btn ghost" onClick={() => setConfirmDefault(false)}>{t("common.cancel")}</button><button className="btn primary" onClick={() => void toDefault()}>{t("wizard.default.button")}</button></>}
      >
        <p>{t("wizard.default.body")}</p>
        <p className="muted">{t("history.willRevert", { count: back.revert.length })}: {back.revert.map((id) => t(`tweak:${id}.name`)).join(", ")}</p>
        {back.apply.length > 0 && <p className="muted">{t("history.willApply", { count: back.apply.length })}: {back.apply.map((id) => t(`tweak:${id}.name`)).join(", ")}</p>}
      </Dialog>
    </>
  );
}
