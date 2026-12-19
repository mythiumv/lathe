import { motion } from "motion/react";
import { AlertTriangle, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { createRestorePoint } from "../lib/actions";
import { api } from "../lib/api";
import { CATEGORIES, DIAL_COLORS } from "../lib/categories";
import { bytes, when } from "../lib/format";
import { navigate, useApp } from "../lib/store";
import type { LogEntry } from "../lib/types";

function useCategoryCounts() {
  const tweaks = useApp((s) => s.tweaks);
  const states = useApp((s) => s.states);
  return useMemo(() => {
    const rows = CATEGORIES.map((c) => {
      const list = tweaks.filter((t) => t.category === c.id && t.osOk && t.hwOk);
      return { ...c, total: list.length, applied: list.filter((t) => states[t.id] === "applied").length };
    }).filter((r) => r.total > 0);
    return { rows, applied: rows.reduce((a, r) => a + r.applied, 0), total: rows.reduce((a, r) => a + r.total, 0) };
  }, [tweaks, states]);
}

/** Concentric rings, one per category: the arc is the applied share. */
function Dial({ rows }: { rows: ReturnType<typeof useCategoryCounts>["rows"] }) {
  const size = 300;
  const c = size / 2;
  const stroke = 6;
  const gap = 3.5;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-hidden style={{ flex: "none", maxWidth: "100%" }}>
      {rows.map((r, i) => {
        const radius = c - stroke - i * (stroke + gap);
        if (radius < 20) return null;
        const frac = r.total ? r.applied / r.total : 0;
        return (
          <g key={r.id} transform={`rotate(-90 ${c} ${c})`}>
            <circle className="dial-track" cx={c} cy={c} r={radius} strokeWidth={stroke} />
            <motion.circle
              className="dial-arc"
              cx={c}
              cy={c}
              r={radius}
              strokeWidth={stroke}
              stroke={DIAL_COLORS[i % DIAL_COLORS.length]}
              initial={{ pathLength: 0 }}
              animate={{ pathLength: Math.max(frac, 0.0001) }}
              transition={{ type: "spring", stiffness: 60, damping: 18, delay: i * 0.035 }}
            />
          </g>
        );
      })}
    </svg>
  );
}

export function Home() {
  const { t } = useTranslation();
  const info = useApp((s) => s.info)!;
  const modules = useApp((s) => s.settings.homeModules);
  const { rows, applied, total } = useCategoryCounts();
  const [recent, setRecent] = useState<LogEntry[]>([]);
  useEffect(() => {
    void api.activityLog(6).then(setRecent);
  }, [applied]);
  const hw = info.hardware;
  const facts: [string, string][] = [
    [t("hw.windows"), t("hw.build", { name: hw.osName, version: hw.displayVersion, build: hw.build, ubr: hw.ubr })],
    [t("hw.cpu"), `${hw.cpuName}${hw.hybrid ? ` (${t("hw.hybrid")})` : ""}`],
    [t("hw.gpu"), hw.gpus.map((g) => g.name).join(", ") || "–"],
    [t("hw.ram"), bytes(hw.ramBytes, 0)],
    [t("hw.disk"), hw.disks.map((d) => `${d.model} (${d.kind})`).join(", ") || "–"],
    [t("hw.device"), hw.laptop ? t("hw.laptop") : t("hw.desktop")],
  ];
  return (
    <>
      <PageHeader title={t("home.greeting")}>
        <div className="row">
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
      {modules.includes("dial") && (
        <section className="panel" style={{ display: "flex", gap: "calc(var(--s) * 8)", flexWrap: "wrap", alignItems: "center" }}>
          <Dial rows={rows} />
          <div className="grow" style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 4)", minWidth: 260 }}>
            <div className="stat">
              <span className="label">{t("home.applied")}</span>
              <span className="value" style={{ fontSize: "2.6rem" }}>{applied}</span>
              <span className="muted">{t("home.appliedOf", { applied, total })}</span>
            </div>
            <p className="faint" style={{ fontSize: "0.86rem", maxWidth: "48ch" }}>{t("home.dialHint")}</p>
            <div className="legend">
              {rows.map((r, i) => (
                <button key={r.id} onClick={() => navigate({ name: "category", arg: r.id })}>
                  <i style={{ background: DIAL_COLORS[i % DIAL_COLORS.length] }} />
                  <motion.span layoutId={`cat-icon-${r.id}`} style={{ display: "inline-flex" }}><r.icon size={15} /></motion.span>
                  <span className="grow">{t(`cat.${r.id}`)}</span>
                  <span className="faint" style={{ fontVariantNumeric: "tabular-nums" }}>{r.applied}/{r.total}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        {modules.includes("overview") && (
          <section className="panel">
            <h2 style={{ marginBottom: "calc(var(--s) * 3)" }}>{t("home.greeting")}</h2>
            <dl style={{ margin: 0, display: "grid", gap: "calc(var(--s) * 2.5)" }}>
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="faint" style={{ fontSize: "0.8rem", fontWeight: 600 }}>{k}</dt>
                  <dd style={{ margin: 0 }}>{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 4)" }}>
          {modules.includes("wizard") && (
            <section className="panel" style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 3)" }}>
              <h2>{t("home.wizardTitle")}</h2>
              <p className="muted">{t("home.wizardBody")}</p>
              <div>
                <button className="btn primary" onClick={() => navigate({ name: "wizard" })}>
                  <Sparkles size={16} /> {t("home.wizardCta")}
                </button>
              </div>
            </section>
          )}
          {modules.includes("recent") && (
            <section className="panel">
              <div className="section-title">
                <h2>{t("home.recent")}</h2>
                <button className="btn ghost small" onClick={() => navigate({ name: "activity" })}>{t("nav.activity")}</button>
              </div>
              {recent.length === 0 ? (
                <p className="muted">{t("home.recentEmpty")}</p>
              ) : (
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
                  {recent.map((e, i) => (
                    <li key={i} className="row spread" style={{ fontSize: "0.88rem" }}>
                      <span>{e.target.includes(".") && !e.target.includes(",") ? t(`tweak:${e.target}.name`, { defaultValue: e.target }) : e.target} <span className="faint">({e.kind})</span></span>
                      <span className="faint">{when(e.ts)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
