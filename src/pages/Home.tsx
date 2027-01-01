import { motion } from "motion/react";
import { Gamepad2, Activity, AlertTriangle, ArrowRight, RotateCcw, Cpu, HardDrive, MemoryStick, Monitor as MonitorIcon, Package, RefreshCw, Rocket, ShieldCheck, Sparkles, Timer, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { createRestorePoint, runBatch } from "../lib/actions";
import { api } from "../lib/api";
import { CATEGORIES, DIAL_COLORS } from "../lib/categories";
import { bytes, when } from "../lib/format";
import { itemName } from "../lib/apps";
import { Dialog } from "../components/ui";
import { findReset, updatePlan } from "../lib/guard";
import { navigate, saveSettings, useApp, type PageName } from "../lib/store";
import type { LogEntry } from "../lib/types";
import { useMotion } from "../theme/motion";

function useCategoryCounts() {
  const tweaks = useApp((s) => s.tweaks);
  const states = useApp((s) => s.states);
  return useMemo(() => {
    const rows = CATEGORIES.map((c, i) => {
      const list = tweaks.filter((t) => t.category === c.id && t.osOk && t.hwOk);
      return { ...c, color: DIAL_COLORS[i % DIAL_COLORS.length], total: list.length, applied: list.filter((t) => states[t.id] === "applied").length };
    }).filter((r) => r.total > 0);
    return { rows, applied: rows.reduce((a, r) => a + r.applied, 0), total: rows.reduce((a, r) => a + r.total, 0) };
  }, [tweaks, states]);
}

type Rows = ReturnType<typeof useCategoryCounts>["rows"];

/**
 * The signature dial: a machined bezel with ticks around concentric category rings.
 * Each ring's bright arc is the applied share of that category.
 */
function Dial({ rows, applied, total, hover, ready }: { rows: Rows; applied: number; total: number; hover: string | null; ready: boolean }) {
  const { t } = useTranslation();
  const { still } = useMotion();
  const size = 360;
  const c = size / 2;
  const bezel = c - 4;
  const stroke = 5;
  const gap = 3.2;
  const first = bezel - 22;
  const ticks = Array.from({ length: 72 }, (_, i) => i);
  return (
    <div className="dial" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={c} cy={c} r={bezel} className="dial-bezel" />
        {ticks.map((i) => {
          const major = i % 6 === 0;
          const a = (i / ticks.length) * Math.PI * 2 - Math.PI / 2;
          const r1 = bezel - 3;
          const r2 = bezel - (major ? 12 : 7);
          return <line key={i} x1={c + r1 * Math.cos(a)} y1={c + r1 * Math.sin(a)} x2={c + r2 * Math.cos(a)} y2={c + r2 * Math.sin(a)} className={major ? "dial-tick major" : "dial-tick"} />;
        })}
        {rows.map((r, i) => {
          const radius = first - i * (stroke + gap);
          if (radius < 58) return null;
          const frac = r.total ? r.applied / r.total : 0;
          const dim = hover && hover !== r.id;
          return (
            <g key={r.id} transform={`rotate(-90 ${c} ${c})`} style={{ opacity: dim ? 0.25 : 1, transition: "opacity 200ms" }}>
              <circle className="dial-track" cx={c} cy={c} r={radius} strokeWidth={stroke} />
              {frac > 0 && (
                <motion.circle
                  className="dial-arc" cx={c} cy={c} r={radius} strokeWidth={stroke} stroke={r.color}
                  initial={{ pathLength: still ? frac : 0 }} animate={{ pathLength: frac }}
                  transition={{ type: "spring", stiffness: 50, damping: 16, delay: still ? 0 : 0.15 + i * 0.04 }}
                />
              )}
            </g>
          );
        })}
      </svg>
      <div className="dial-readout" aria-live="polite">
        {ready ? (
          <>
            <motion.span className="dial-value" key={applied} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>{applied}</motion.span>
            <span className="dial-caption">{t("home.appliedOf", { applied, total })}</span>
          </>
        ) : (
          <span className="dial-caption checking">{t("home.checking")}</span>
        )}
      </div>
    </div>
  );
}

const TOOLS: { name: PageName; icon: typeof Trash2; key: string; hint: string }[] = [
  { name: "cleanup", icon: Trash2, key: "nav.cleanup", hint: "home.tool.cleanup" },
  { name: "startup", icon: Rocket, key: "nav.startup", hint: "home.tool.startup" },
  { name: "monitor", icon: Activity, key: "nav.monitor", hint: "home.tool.monitor" },
  { name: "benchmark", icon: Timer, key: "nav.benchmark", hint: "home.tool.benchmark" },
  { name: "apps", icon: Package, key: "nav.apps", hint: "home.tool.apps" },
  { name: "games", icon: Gamepad2, key: "nav.games", hint: "home.tool.games" },
];

export function Home() {
  const { t } = useTranslation();
  const info = useApp((s) => s.info)!;
  const modules = useApp((s) => s.settings.homeModules);
  const { rows, applied, total } = useCategoryCounts();
  const ready = useApp((s) => s.statesReady);
  const [hover, setHover] = useState<string | null>(null);
  const [recent, setRecent] = useState<LogEntry[]>([]);
  const [recorded, setRecorded] = useState<string[]>([]);
  const states = useApp((s) => s.states);
  const busy = useApp((s) => !!s.busy);
  const tweaks = useApp((s) => s.tweaks);
  useEffect(() => {
    void api.activityLog(5).then(setRecent);
    void api.changeLog().then((c) => setRecorded(Object.keys(c)), () => setRecorded([]));
  }, [applied]);
  // Lathe applied these and still has their previous values, but they read as not applied: something reset them.
  const report = useApp((s) => s.settings.updateReport);
  const [showReport, setShowReport] = useState(false);
  const since = updatePlan(ready ? report : null, states, tweaks);
  const reset = ready ? findReset(recorded, states, tweaks).filter((id) => !since.open.some((c) => c.id === id)) : [];
  const hw = info.hardware;
  const specs = [
    { icon: MonitorIcon, text: `${hw.osName} ${hw.displayVersion}`, title: t("hw.build", { name: hw.osName, version: hw.displayVersion, build: hw.build, ubr: hw.ubr }) },
    { icon: Cpu, text: hw.cpuName.replace(/\s+\d+-Core Processor$/i, "").replace(/\(R\)|\(TM\)/g, ""), title: hw.cpuName },
    ...hw.gpus.slice(0, 1).map((g) => ({ icon: MonitorIcon, text: g.name.replace(/^NVIDIA |^AMD |^Intel\(R\) /, ""), title: g.name })),
    { icon: MemoryStick, text: bytes(hw.ramBytes, 0), title: t("hw.ram") },
    ...hw.disks.filter((d) => d.kind !== "Unknown").slice(0, 1).map((d) => ({ icon: HardDrive, text: d.kind, title: d.model })),
  ];
  return (
    <>
      <PageHeader title={t("home.greeting")}>
        <div className="row spread">
          <ul className="specs" aria-label={t("home.system")}>
            {specs.map((s, i) => (
              <li key={i} title={s.title}><s.icon size={14} /> {s.text}</li>
            ))}
          </ul>
          <button className="btn" onClick={() => void createRestorePoint()}>
            <ShieldCheck size={16} /> {t("home.restore")}
          </button>
        </div>
      </PageHeader>
      {!info.admin && (
        <div className="warn-box" role="alert">
          <AlertTriangle size={18} /> {t("home.notAdmin")}
        </div>
      )}
      {report && since.open.length > 0 && (
        <section className="panel feature" role="status">
          <span className="empty-icon" style={{ color: "var(--c-warning)" }}><RefreshCw size={20} /></span>
          <div className="grow">
            <h2>{t("update.title", { count: since.open.length })}</h2>
            <p className="muted" style={{ marginTop: 6 }}>{t("update.body", { from: report.from, to: report.to })}</p>
          </div>
          <button className="btn ghost" onClick={() => void saveSettings({ updateReport: null })}>{t("update.dismiss")}</button>
          <button className="btn primary" onClick={() => setShowReport(true)}>{t("update.show")}</button>
        </section>
      )}
      <Dialog
        open={showReport}
        onClose={() => setShowReport(false)}
        title={t("update.title", { count: since.open.length })}
        footer={<>
          <button className="btn ghost" onClick={() => setShowReport(false)}>{t("common.cancel")}</button>
          <button className="btn primary" disabled={busy || since.apply.length + since.revert.length === 0} onClick={() => { setShowReport(false); void runBatch(since.apply, since.revert); }}>{t("update.putBack", { count: since.apply.length + since.revert.length })}</button>
        </>}
      >
        <ul className="recent-list">
          {since.open.map((c) => (
            <li key={c.id}>
              <span className="grow">{itemName(c.id)}</span>
              <span className="faint">{t(c.was ? "update.wasOn" : "update.wasOff")}</span>
            </li>
          ))}
        </ul>
        {since.open.length > since.apply.length + since.revert.length && <p className="muted" style={{ marginTop: 12 }}>{t("update.danger")}</p>}
      </Dialog>
      {reset.length > 0 && (
        <section className="panel feature" role="status">
          <span className="empty-icon" style={{ color: "var(--c-warning)" }}><RotateCcw size={20} /></span>
          <div className="grow">
            <h2>{t("health.title", { count: reset.length })}</h2>
            <p className="muted" style={{ marginTop: 6 }}>
              {t("health.body", { count: reset.length })}{" "}
              {reset.slice(0, 3).map((id) => t(`tweak:${id}.name`)).join(", ")}{reset.length > 3 ? ` ${t("health.more", { count: reset.length - 3 })}` : ""}
            </p>
          </div>
          <button className="btn primary" disabled={busy} onClick={() => void runBatch(reset, [], { allowDangerous: reset.some((id) => tweaks.find((x) => x.id === id)?.risk === "dangerous") })}>{t("health.reapply")}</button>
        </section>
      )}
      {modules.includes("dial") && (
        <section className="panel hero">
          <Dial rows={rows} applied={applied} total={total} hover={hover} ready={ready} />
          <div className="hero-side">
            <div>
              <h2>{t("home.applied")}</h2>
              <p className="faint dial-hint" style={{ fontSize: "0.86rem", marginTop: 4 }}>{t("home.dialHint")}</p>
            </div>
            <div className="cat-rows" onMouseLeave={() => setHover(null)}>
              {rows.map((r) => (
                <button key={r.id} className="cat-row" onMouseEnter={() => setHover(r.id)} onFocus={() => setHover(r.id)} onBlur={() => setHover(null)} onClick={() => navigate({ name: "category", arg: r.id })}>
                  <motion.span layoutId={`cat-icon-${r.id}`} className="cat-icon" style={{ color: r.color }}><r.icon size={15} /></motion.span>
                  <span className="cat-name">{t(`cat.${r.id}`)}</span>
                  <span className="cat-count">{ready ? r.applied : "–"}<span className="faint">/{r.total}</span></span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
      <div className="home-grid">
        {modules.includes("wizard") && (
          <section className="panel feature">
            <span className="empty-icon"><Sparkles size={22} /></span>
            <div className="grow">
              <h2>{t("home.wizardTitle")}</h2>
              <p className="muted" style={{ marginTop: 6 }}>{t("home.wizardBody")}</p>
            </div>
            <button className="btn primary" onClick={() => navigate({ name: "wizard" })}>
              {t("home.wizardCta")} <ArrowRight size={16} />
            </button>
          </section>
        )}
        {modules.includes("overview") && (
          <section className="tools">
            {TOOLS.map((x) => (
              <button key={x.name} className="panel tool" onClick={() => navigate({ name: x.name })}>
                <x.icon size={18} />
                <span className="tool-name">{t(x.key)}</span>
                <span className="faint tool-hint">{t(x.hint)}</span>
              </button>
            ))}
          </section>
        )}
        {modules.includes("recent") && (
          <section className="panel recent">
            <div className="section-title">
              <h2>{t("home.recent")}</h2>
              <button className="btn ghost small" onClick={() => navigate({ name: "activity" })}>{t("nav.activity")}</button>
            </div>
            {recent.length === 0 ? (
              <p className="muted" style={{ fontSize: "0.9rem" }}>{t("home.recentEmpty")}</p>
            ) : (
              <ul className="recent-list">
                {recent.map((e, i) => (
                  <li key={i}>
                    <span className="grow">{itemName(e.target)}</span>
                    <span className="chip" data-kind={e.kind}>{t(`activity.kind.${e.kind}`, { defaultValue: e.kind })}</span>
                    <span className="faint">{when(e.ts)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </>
  );
}
