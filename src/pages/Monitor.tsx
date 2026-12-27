import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { Activity } from "lucide-react";
import { EmptyState, Sparkline } from "../components/ui";
import { api } from "../lib/api";
import { bytes, rate } from "../lib/format";
import type { ProcessUse, Sample } from "../lib/types";

const HISTORY = 60;

/** Polls once per second; pauses while the window is hidden and stops when the page unmounts. */
function useSamples() {
  const [history, setHistory] = useState<Sample[]>([]);
  const timer = useRef<number>(0);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (!alive) return;
      if (!document.hidden) {
        try {
          const s = await api.monitorSample();
          if (alive) setHistory((h) => [...h.slice(-(HISTORY - 1)), s]);
        } catch {
          /* sampling errors are transient */
        }
      }
      timer.current = window.setTimeout(tick, 1000);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer.current);
    };
  }, []);
  return history;
}

function Tile({ title, value, sub, children }: { title: string; value: string; sub?: string; children?: React.ReactNode }) {
  return (
    <section className="panel stat" aria-label={title}>
      <span className="label">{title}</span>
      <span className="value">{value}</span>
      {sub && <span className="faint" style={{ fontSize: "0.82rem" }}>{sub}</span>}
      {children}
    </section>
  );
}

function TopList({ title, list, show }: { title: string; list: ProcessUse[]; show: (p: ProcessUse) => string }) {
  return (
    <section className="panel">
      <h2 style={{ marginBottom: "calc(var(--s) * 2)" }}>{title}</h2>
      <table className="table">
        <tbody>
          {list.map((p) => (
            <tr key={p.name}>
              <td style={{ wordBreak: "break-word" }}>{p.name}{p.count > 1 && <span className="faint"> × {p.count}</span>}</td>
              <td className="num">{show(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Monitor() {
  const { t } = useTranslation();
  const h = useSamples();
  const s = h[h.length - 1];
  const na = t("monitor.na");
  return (
    <>
      <PageHeader title={t("monitor.title")} lead={t("monitor.lead")} />
      {!s ? (
        <EmptyState icon={Activity} busy title={t("monitor.starting")} />
      ) : (
        <>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <Tile title={t("monitor.cpu")} value={`${s.cpu.toFixed(0)}%`} sub={t("monitor.processes", { count: s.processes })}>
              <Sparkline data={h.map((x) => x.cpu)} max={100} />
            </Tile>
            <Tile title={t("monitor.memory")} value={`${bytes(s.memUsed)} / ${bytes(s.memTotal, 0)}`} sub={`${((s.memUsed / s.memTotal) * 100).toFixed(0)}%`}>
              <Sparkline data={h.map((x) => x.memUsed)} max={s.memTotal} />
            </Tile>
            <Tile title={t("monitor.gpu")} value={s.gpuUtil == null ? na : `${s.gpuUtil}%`} sub={s.gpuName ?? t("monitor.gpuNote")}>
              {s.gpuUtil != null && <Sparkline data={h.map((x) => x.gpuUtil ?? 0)} max={100} />}
              {s.gpuMemUsed != null && <span className="faint" style={{ fontSize: "0.82rem" }}>{bytes(s.gpuMemUsed)} / {bytes(s.gpuMemTotal)}</span>}
            </Tile>
            <Tile title={t("monitor.disk")} value={`${rate(s.diskRead + s.diskWrite)}`} sub={`${t("monitor.read")} ${rate(s.diskRead)} · ${t("monitor.write")} ${rate(s.diskWrite)}. ${t("monitor.diskNote")}`}>
              <Sparkline data={h.map((x) => x.diskRead)} data2={h.map((x) => x.diskWrite)} />
            </Tile>
            <Tile title={t("monitor.network")} value={rate(s.netRx + s.netTx)} sub={`${t("monitor.down")} ${rate(s.netRx)} · ${t("monitor.up")} ${rate(s.netTx)}`}>
              <Sparkline data={h.map((x) => x.netRx)} data2={h.map((x) => x.netTx)} />
            </Tile>
            <Tile title={t("monitor.temps")} value={s.gpuTemp != null ? `${s.gpuTemp} °C` : na} sub={t("monitor.gpuTemp")}>
              <div className="row spread" style={{ fontSize: "0.88rem" }}>
                <span className="muted">{t("monitor.acpiTemp")}</span>
                <span title={s.acpiTemp == null ? t("monitor.naHint") : undefined}>{s.acpiTemp != null ? `${s.acpiTemp.toFixed(0)} °C` : na}</span>
              </div>
              {(s.gpuTemp == null || s.acpiTemp == null) && <span className="faint" style={{ fontSize: "0.78rem" }}>{t("monitor.naHint")}</span>}
            </Tile>
          </div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <TopList title={t("monitor.topCpu")} list={s.topCpu} show={(p) => `${p.cpu.toFixed(1)}%`} />
            <TopList title={t("monitor.topMem")} list={s.topMem} show={(p) => bytes(p.mem)} />
          </div>
          <section className="panel">
            <h2 style={{ marginBottom: "calc(var(--s) * 3)" }}>{t("monitor.cores")}</h2>
            <div className="cores">
              {s.cores.map((c, i) => (
                <div key={i} className="core" title={`#${i}: ${c.toFixed(0)}%`}>
                  <div className="core-track"><i style={{ transform: `scaleY(${Math.max(2, c) / 100})` }} /></div>
                  <span>{c.toFixed(0)}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}
