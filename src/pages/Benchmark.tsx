import { Timer, Trash2 } from "lucide-react";
import { Dialog, EmptyState } from "../components/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { api } from "../lib/api";
import { bytes, when } from "../lib/format";
import { toast } from "../lib/store";
import type { Benchmark as Snap } from "../lib/types";

const METRICS: { key: keyof Snap; fmt: (v: number) => string }[] = [
  { key: "bootMs", fmt: (v) => `${(v / 1000).toFixed(1)} s` },
  { key: "idleRamBytes", fmt: (v) => bytes(v) },
  { key: "processes", fmt: (v) => String(v) },
  { key: "services", fmt: (v) => String(v) },
  { key: "backgroundCpu", fmt: (v) => `${v.toFixed(1)}%` },
  { key: "diskLatencyMs", fmt: (v) => `${v.toFixed(2)} ms` },
  { key: "startupItems", fmt: (v) => String(v) },
];

function Bars({ a, b, fmt }: { a: number | null; b: number | null; fmt: (v: number) => string }) {
  const max = Math.max(a ?? 0, b ?? 0, 1e-9);
  const bar = (v: number | null, color: string) => (
    <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
      <div style={{ flex: 1, height: 10, background: "var(--c-border)", borderRadius: 99 }}>
        <div style={{ width: `${((v ?? 0) / max) * 100}%`, height: "100%", background: color, borderRadius: 99, transition: "width .5s" }} />
      </div>
      <span style={{ width: 90, textAlign: "end", fontVariantNumeric: "tabular-nums", fontSize: "0.85rem" }}>{v == null ? "N/A" : fmt(v)}</span>
    </div>
  );
  return <div style={{ display: "grid", gap: 4 }}>{bar(a, "var(--c-text-faint)")}{bar(b, "var(--c-accent)")}</div>;
}

/** Change from A to B. Every metric is lower-is-better, so a drop is shown as an improvement. */
function Delta({ a, b }: { a: number | null; b: number | null }) {
  const { t } = useTranslation();
  if (a == null || b == null || a === 0) return <span className="faint num">–</span>;
  const pct = ((b - a) / a) * 100;
  if (Math.abs(pct) < 0.5) return <span className="faint num">{t("bench.same")}</span>;
  return (
    <span className="num" style={{ fontWeight: 650, color: pct < 0 ? "var(--c-success)" : "var(--c-danger)" }} title={t(pct < 0 ? "bench.improved" : "bench.worse")}>
      {pct < 0 ? "−" : "+"}{Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0)}%
    </span>
  );
}

export function Benchmark() {
  const { t } = useTranslation();
  const [list, setList] = useState<Snap[]>([]);
  const [label, setLabel] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [base, setBase] = useState<string | null>(null);
  const [cmp, setCmp] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Snap | null>(null);
  const remove = async (s: Snap) => {
    setDeleting(null);
    try {
      await api.benchDelete(s.ts);
      setList((l) => l.filter((x) => x.ts !== s.ts));
    } catch (e) {
      toast(String(e), "error");
    }
  };
  useEffect(() => {
    void api.benchList().then((l) => {
      setList(l);
      if (l.length >= 2) { setBase(l[0].ts); setCmp(l[l.length - 1].ts); }
    });
  }, []);
  const run = async () => {
    setProgress(0);
    try {
      const snap = await api.benchRun(label || (list.length ? t("bench.snapshotN", { n: list.length + 1 }) : t("bench.labelPlaceholder")), setProgress);
      setList((l) => [...l, snap]);
      setCmp(snap.ts);
      if (!base) setBase(list[0]?.ts ?? snap.ts);
      setLabel("");
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setProgress(null);
    }
  };
  const A = list.find((x) => x.ts === base);
  const B = list.find((x) => x.ts === cmp);
  const name = (s: Snap) => `${s.label} (${when(s.ts)})`;
  return (
    <>
      <PageHeader title={t("bench.title")} lead={t("bench.lead")}>
        <form className="row" onSubmit={(e) => { e.preventDefault(); void run(); }}>
          <input className="input" aria-label={t("bench.label")} placeholder={list.length ? t("bench.snapshotN", { n: list.length + 1 }) : t("bench.labelPlaceholder")} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} />
          <button className="btn primary" type="submit" disabled={progress !== null}>{progress !== null ? t("bench.running") : t("bench.run")}</button>
        </form>
        {progress !== null && <div className="progress" style={{ maxWidth: 420 }}><div style={{ width: `${progress}%` }} /></div>}
      </PageHeader>
      {list.length === 0 ? (
        <EmptyState icon={Timer} busy={progress !== null} title={t("bench.empty")} body={t("bench.emptyBody")} />
      ) : (
        <>
          {list.length >= 2 && (
            <section className="panel" style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 4)" }}>
              <div className="row">
                <h2 className="grow">{t("bench.compare")}</h2>
                <select className="input" aria-label={t("bench.baseline")} value={base ?? ""} onChange={(e) => setBase(e.target.value)}>{list.map((s) => <option key={s.ts} value={s.ts}>{name(s)}</option>)}</select>
                <select className="input" aria-label={t("bench.compare")} value={cmp ?? ""} onChange={(e) => setCmp(e.target.value)}>{list.map((s) => <option key={s.ts} value={s.ts}>{name(s)}</option>)}</select>
              </div>
              {A && B && METRICS.map((m) => (
                <div key={m.key} style={{ display: "grid", gridTemplateColumns: "220px 1fr 72px", gap: 12, alignItems: "center" }}>
                  <div><div>{t(`bench.metric.${m.key}`)}</div><div className="faint" style={{ fontSize: "0.78rem" }}>{t("bench.better")}</div></div>
                  <Bars a={A[m.key] as number | null} b={B[m.key] as number | null} fmt={m.fmt} />
                  <Delta a={A[m.key] as number | null} b={B[m.key] as number | null} />
                </div>
              ))}
            </section>
          )}
          <section className="panel flush" style={{ overflowX: "auto" }}>
            <table className="table">
              <thead><tr><th>{t("bench.label")}</th>{METRICS.map((m) => <th key={m.key} className="num">{t(`bench.metric.${m.key}`)}</th>)}<th /></tr></thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.ts}>
                    <td>{s.label}<div className="faint" style={{ fontSize: "0.78rem" }}>{when(s.ts)}</div></td>
                    {METRICS.map((m) => <td key={m.key} className="num">{s[m.key] == null ? "N/A" : m.fmt(s[m.key] as number)}</td>)}
                    <td><button className="btn ghost small" aria-label={t("bench.delete")} title={t("bench.delete")} onClick={() => setDeleting(s)}><Trash2 size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("bench.deleteTitle")}
        footer={<><button className="btn ghost" onClick={() => setDeleting(null)}>{t("common.cancel")}</button><button className="btn danger" onClick={() => deleting && void remove(deleting)}>{t("bench.delete")}</button></>}
      >
        <p>{deleting && t("bench.deleteBody", { name: name(deleting) })}</p>
      </Dialog>
    </>
  );
}
