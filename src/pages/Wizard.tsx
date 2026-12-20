import { AnimatePresence, motion } from "motion/react";
import { Check, Gamepad2, Briefcase, Lock, Scale } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { RiskBadge } from "../components/ui";
import { api } from "../lib/api";
import { bytes } from "../lib/format";
import { getState, navigate, refreshStates, setState, toast, useApp } from "../lib/store";
import type { Change, Tweak } from "../lib/types";

type Goal = "gaming" | "work" | "privacy" | "balanced";
const GOALS: { id: Goal; icon: typeof Lock }[] = [
  { id: "balanced", icon: Scale },
  { id: "gaming", icon: Gamepad2 },
  { id: "work", icon: Briefcase },
  { id: "privacy", icon: Lock },
];

/**
 * Recommendation rule: compatible, never dangerous, tagged for the goal, and
 * either Safe or Moderate when explicitly tagged for that goal. Hardware-specific
 * items only appear when the hardware matches.
 */
export function recommend(tweaks: Tweak[], states: Record<string, string>, goal: Goal) {
  return tweaks.filter(
    (t) => t.risk !== "dangerous" && t.risk !== "advanced" && t.osOk && t.hwOk && states[t.id] === "notapplied" && t.goals.includes(goal),
  );
}

export function Wizard() {
  const { t } = useTranslation();
  const info = useApp((s) => s.info)!;
  const tweaks = useApp((s) => s.tweaks);
  const states = useApp((s) => s.states);
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal>("balanced");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [plan, setPlan] = useState<Record<string, Change[]>>({});
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<{ ok: number; failed: number } | null>(null);
  const list = useMemo(() => recommend(tweaks, states, goal), [tweaks, states, goal]);
  const hw = info.hardware;
  const steps = ["detect", "goal", "review", "apply"];

  const toReview = async () => {
    setPicked(new Set(list.map((x) => x.id)));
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
    setState({ busy: { label: t("wizard.applying"), done: 0, total: ids.length } });
    try {
      const dryRun = getState().settings.dryRun;
      const r = await api.applyTweaks(ids, { dryRun, allowDangerous: false, restorePoint: !dryRun }, (p) => {
        setProgress({ done: p.index + 1, total: ids.length });
        setState((s) => ({ busy: s.busy && { ...s.busy, done: p.index + 1, current: p.id } }));
      });
      setResult({ ok: r.ok.length, failed: r.failed.length });
      if (r.failed.length) toast(r.failed.map(([id, e]) => `${t(`tweak:${id}.name`)}: ${e}`).join("\n"), "error");
    } catch (e) {
      toast(String(e), "error");
      setResult({ ok: 0, failed: ids.length });
    } finally {
      setState({ busy: null });
      await refreshStates();
    }
  };
  const reason = (x: Tweak) => [t("wizard.reason.goal"), x.hw ? t("wizard.reason.hw") : null, x.risk === "safe" ? t("wizard.reason.safe") : null].filter(Boolean).join(", ");

  return (
    <>
      <PageHeader title={t("wizard.title")} lead={t("wizard.lead")}>
        <ol className="steps" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {steps.map((s, i) => (
            <li key={s} className="step" data-active={i === step} data-done={i < step}>
              <b>{i < step ? <Check size={14} /> : i + 1}</b> {t(`wizard.step.${s}`)}
            </li>
          ))}
        </ol>
      </PageHeader>
      <AnimatePresence mode="wait">
        <motion.section key={step} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 4)" }}>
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
              <div><button className="btn primary" onClick={() => setStep(1)}>{t("wizard.next")}</button></div>
            </>
          )}
          {step === 1 && (
            <>
              <div className="grid goals" role="radiogroup" aria-label={t("wizard.step.goal")}>
                {GOALS.map((g) => (
                  <button key={g.id} role="radio" aria-checked={goal === g.id} aria-pressed={goal === g.id} className="panel goal" onClick={() => setGoal(g.id)}>
                    <g.icon size={22} color="var(--c-accent)" />
                    <h3>{t(`wizard.goal.${g.id}`)}</h3>
                    <p className="muted" style={{ fontSize: "0.88rem" }}>{t(`wizard.goal.${g.id}.desc`)}</p>
                    <span className="goal-count">{t("wizard.goalCount", { count: recommend(tweaks, states, g.id).length })}</span>
                  </button>
                ))}
              </div>
              <p className="faint" style={{ fontSize: "0.85rem" }}>{t("wizard.noDanger")}</p>
              <div className="row">
                <button className="btn ghost" onClick={() => setStep(0)}>{t("wizard.back")}</button>
                <button className="btn primary" onClick={() => void toReview()}>{t("wizard.next")}</button>
              </div>
            </>
          )}
          {step === 2 && (
            <>
              {list.length === 0 ? (
                <div className="panel empty">{t("wizard.none")}</div>
              ) : (
                <div className="panel flush">
                  <div style={{ padding: "calc(var(--s) * 3) calc(var(--s) * 5)" }} className="muted">{t("wizard.selected", { count: picked.size, total: list.length })}</div>
                  {list.map((x) => (
                    <label key={x.id} className="tweak" style={{ display: "flex", gap: "calc(var(--s) * 3)", padding: "calc(var(--s) * 3) calc(var(--s) * 5)", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        className="check"
                        checked={picked.has(x.id)}
                        onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })}
                      />
                      <div className="grow">
                        <div className="row"><span className="tweak-title">{t(`tweak:${x.id}.name`)}</span><RiskBadge risk={x.risk} /></div>
                        <div className="tweak-desc">{t(`tweak:${x.id}.desc`)}</div>
                        <div className="faint" style={{ fontSize: "0.8rem" }}>{t("wizard.why", { reason: reason(x) })}</div>
                        {(plan[x.id] ?? []).map((c, i) => (
                          <div key={i} className="change-line">{c.target}: {c.from} → {c.to}</div>
                        ))}
                      </div>
                    </label>
                  ))}
                </div>
              )}
              <div className="sticky-actions">
                <span className="muted grow">{t("wizard.selected", { count: picked.size, total: list.length })}</span>
                <button className="btn ghost" onClick={() => setStep(1)}>{t("wizard.back")}</button>
                <button className="btn primary" disabled={!picked.size} onClick={() => void apply()}>{t("wizard.apply")}</button>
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
                  <p>{t("wizard.doneBody", { ok: result.ok })}</p>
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
    </>
  );
}
