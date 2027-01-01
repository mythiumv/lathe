import { Gamepad2, Play, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { EmptyState, Segmented } from "../components/ui";
import { api } from "../lib/api";
import { when } from "../lib/format";
import { advise, change, differing, limit, type SiegeGoal } from "../lib/siege";
import { toast, useApp } from "../lib/store";
import type { Siege, SiegeReport } from "../lib/types";

function Delta({ now, before }: { now: number; before?: number }) {
  const { t } = useTranslation();
  if (!before) return null;
  const pct = change(now, before);
  if (pct === null) return <span className="faint">{t("siege.same")}</span>;
  return <span style={{ fontWeight: 650, color: pct > 0 ? "var(--c-success)" : "var(--c-danger)" }}>{pct > 0 ? "+" : "−"}{Math.abs(pct).toFixed(0)}%</span>;
}

export function GameSettings() {
  const { t } = useTranslation();
  const gpus = useApp((s) => s.info!.hardware.gpus);
  const dryRun = useApp((s) => s.settings.dryRun);
  const [data, setData] = useState<Siege | null>();
  const [goal, setGoal] = useState<SiegeGoal>("fps");
  // Only what the person changed by hand; the rest follows the advice.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const load = () => api.siegeRead().then(setData, (e) => { setData(null); toast(String(e), "error"); });
  useEffect(() => {
    void load();
    // Coming back from the game: its settings or benchmark results may be new.
    const focus = () => void load();
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, []);
  const last = data?.reports[0];
  const advice = useMemo(() => (data ? advise(data.values, goal, gpus.map((g) => g.vendor), last) : []), [data, goal, gpus, last]);
  const on = (key: string, pick: boolean) => ticked[key] ?? pick;
  const chosen = advice.filter((a) => on(a.key, a.pick));
  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast(done, "success");
      setTicked({});
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setBusy(false);
      void load();
    }
  };
  const value = (key: string, v: string) => key === "FPSLimit" && Number(v) ? v : t(`siege.val.${key}.${Number(v)}`, { defaultValue: t(`siege.val.${Number(v)}`, { defaultValue: t("siege.val.level", { n: v }) }) });
  const held = limit(last);

  if (!data) return (
    <>
      <PageHeader title={t("siege.title")} lead={t("siege.lead")} />
      <EmptyState icon={Gamepad2} busy={data === undefined} title={t(data === undefined ? "siege.loading" : "siege.none")} body={data === undefined ? undefined : t("siege.noneBody")} />
    </>
  );
  return (
    <>
      <PageHeader title={t("siege.title")} lead={t("siege.lead")} />
      <section className="panel" style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 4)" }}>
        <div className="row">
          <h2 className="grow">{t("siege.game")}</h2>
          <Segmented label={t("siege.goal")} value={goal} onChange={(g) => { setGoal(g); setTicked({}); }} options={[{ value: "fps", label: t("siege.goal.fps") }, { value: "looks", label: t("siege.goal.looks") }]} />
        </div>
        {held && <p className="muted">{t(`siege.limit.${held}`)}</p>}
        {goal === "fps" && data.values.OverallQualityLevelName !== "Custom" && <p className="muted">{t("siege.preset")}</p>}
        {advice.length === 0 ? <p>{t("siege.good")}</p> : advice.map((a) => (
          <label key={a.key} className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start", cursor: "pointer" }}>
            <input type="checkbox" checked={on(a.key, a.pick)} onChange={(e) => setTicked({ ...ticked, [a.key]: e.target.checked })} style={{ marginTop: 4 }} />
            <span className="grow">
              <span style={{ fontWeight: 600 }}>{t(`siege.set.${a.key}`)}</span>
              <span className="muted" style={{ display: "block", fontSize: "0.88rem" }}>{t(`siege.why.${a.key}`)}</span>
            </span>
            <span className="chip">{t("siege.fromTo", { from: value(a.key, a.from), to: value(a.key, a.to) })}</span>
          </label>
        ))}
        {data.running && <p className="muted" role="status">{t("siege.running")}</p>}
        <div className="row">
          <span className="grow" />
          {data.undo > 0 && <button className="btn ghost" disabled={busy || data.running || dryRun} onClick={() => void run(api.siegeUndo, t("siege.undone"))}><Undo2 size={16} /> {t("siege.undo", { count: data.undo })}</button>}
          {advice.length > 0 && <button className="btn primary" disabled={busy || data.running || dryRun || !chosen.length} title={dryRun ? t("settings.dryRun") : undefined} onClick={() => void run(() => api.siegeApply(Object.fromEntries(chosen.map((a) => [a.key, a.to]))), t("siege.applied", { count: chosen.length }))}>{t("siege.apply", { count: chosen.length })}</button>}
        </div>
      </section>
      <section className="panel" style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 4)", overflowX: "auto" }}>
        <div className="row">
          <div className="grow">
            <h2>{t("siege.bench")}</h2>
            <p className="muted" style={{ marginTop: 6 }}>{t("siege.benchHow")}</p>
          </div>
          <button className="btn" disabled={data.running} onClick={() => void api.siegeLaunch().catch((e) => toast(String(e), "error"))}><Play size={16} /> {t("siege.launch")}</button>
        </div>
        {data.reports.length > 0 && (
          <table className="table">
            <thead><tr><th>{t("siege.col.run")}</th><th className="num">{t("siege.col.avg")}</th><th className="num">{t("siege.col.min")}</th><th className="num">{t("siege.col.max")}</th><th>{t("siege.col.changed")}</th></tr></thead>
            <tbody>
              {data.reports.map((r, i) => {
                const before: SiegeReport | undefined = data.reports[i + 1];
                const diff = before ? differing(r, before) : [];
                return (
                  <tr key={r.ts}>
                    <td>{when(r.ts)}</td>
                    <td className="num">{r.avg.toFixed(0)} <Delta now={r.avg} before={before?.avg} /></td>
                    <td className="num">{r.min.toFixed(0)}</td>
                    <td className="num">{r.max.toFixed(0)}</td>
                    <td>{diff.length ? diff.map(([k, a, b]) => <div key={k}>{t("siege.diff", { name: k, from: a, to: b })}</div>) : <span className="faint">{before ? t("siege.noDiff") : "–"}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
