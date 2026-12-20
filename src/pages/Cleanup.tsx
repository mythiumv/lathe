import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { Trash2 } from "lucide-react";
import { Dialog, EmptyState } from "../components/ui";
import { api } from "../lib/api";
import { bytes } from "../lib/format";
import { toast } from "../lib/store";
import type { ScanResult } from "../lib/types";

function FileList({ id }: { id: string }) {
  const [files, setFiles] = useState<{ path: string; size: number }[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    api.cleanupFiles(id).then(setFiles, () => setFiles([]));
  }, [id]);
  const v = useVirtualizer({ count: files?.length ?? 0, getScrollElement: () => ref.current, estimateSize: () => 24, overscan: 20 });
  return (
    <div ref={ref} style={{ maxHeight: 260, overflow: "auto", borderTop: "1px solid var(--c-border)" }}>
      <div style={{ height: v.getTotalSize(), position: "relative" }}>
        {v.getVirtualItems().map((it) => {
          const f = files![it.index];
          return (
            <div key={it.key} className="row change-line" style={{ position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${it.start}px)`, height: 24, padding: "0 calc(var(--s) * 5)", flexWrap: "nowrap" }}>
              <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.path}</span>
              <span>{bytes(f.size)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Last scan survives page changes for this session.
let lastScan: ScanResult[] | null = null;
let lastSel: Set<string> = new Set();

export function Cleanup() {
  const { t } = useTranslation();
  const [scan, setScanState] = useState<ScanResult[] | null>(lastScan);
  const setScan = (r: ScanResult[]) => { lastScan = [...r].sort((a, b) => b.bytes - a.bytes); setScanState(lastScan); };
  const [scanning, setScanning] = useState(false);
  const [sel, setSelState] = useState<Set<string>>(lastSel);
  const setSel = (f: Set<string> | ((s: Set<string>) => Set<string>)) => setSelState((s) => (lastSel = typeof f === "function" ? f(s) : f));
  const [open, setOpen] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [running, setRunning] = useState(false);
  const run = async () => {
    setScanning(true);
    try {
      const r = await api.cleanupScan();
      setScan(r);
      setSel(new Set(r.filter((x) => x.safe && x.files > 0).map((x) => x.id)));
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setScanning(false);
    }
  };
  const chosen = (scan ?? []).filter((x) => sel.has(x.id));
  const size = chosen.reduce((a, x) => a + x.bytes, 0);
  const files = chosen.reduce((a, x) => a + x.files, 0);
  const clean = async () => {
    setConfirm(false);
    setRunning(true);
    try {
      const r = await api.cleanupRun([...sel]);
      toast(t("cleanup.result", { size: bytes(r.freed), deleted: r.deleted, skipped: r.skipped }), "success");
      await run();
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setRunning(false);
    }
  };
  const total = (scan ?? []).reduce((a, x) => a + x.bytes, 0);
  const largest = Math.max(1, ...(scan ?? []).map((x) => x.bytes));
  return (
    <>
      <PageHeader title={t("cleanup.title")} lead={t("cleanup.lead")} />
      {!scan ? (
        <EmptyState icon={Trash2} busy={scanning} title={scanning ? t("cleanup.scanning") : t("cleanup.emptyTitle")} body={t("cleanup.empty")}>
          <button className="btn primary" onClick={() => void run()} disabled={scanning}>{t("cleanup.scan")}</button>
        </EmptyState>
      ) : (
        <>
          <section className="panel summary">
            <div>
              <span className="summary-label">{t("cleanup.found")}</span>
              <span className="summary-value">{bytes(total)}</span>
            </div>
            <div>
              <span className="summary-label">{t("cleanup.selectedLabel")}</span>
              <span className="summary-value accent">{bytes(size)}</span>
            </div>
            <div className="row" style={{ marginInlineStart: "auto" }}>
              <button className="btn ghost" onClick={() => void run()} disabled={scanning || running}>{scanning ? t("cleanup.scanning") : t("cleanup.rescan")}</button>
              <button className="btn primary" disabled={!sel.size || running} onClick={() => setConfirm(true)}>{running ? t("cleanup.deleting") : t("cleanup.clean")}</button>
            </div>
          </section>
          <div className="panel flush">
            {scan.map((x) => (
              <div key={x.id} className="tweak" data-applied={sel.has(x.id)} data-empty={!x.files || undefined}>
                <div className="tweak-head" style={{ cursor: x.files ? "pointer" : "default" }} onClick={() => x.files && setSel((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })}>
                  <input type="checkbox" className="check" aria-label={t(`clean.${x.id}`)} checked={sel.has(x.id)} disabled={!x.files} onClick={(e) => e.stopPropagation()} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })} />
                  <div className="grow">
                    <div className="row" style={{ gap: 8 }}>
                      <span className="tweak-title">{t(`clean.${x.id}`)}</span>
                      {!x.safe && <span className="risk risk-moderate">{t("cleanup.review")}</span>}
                    </div>
                    <div className="tweak-meta">
                      <span>{t("cleanup.files", { count: x.files })}</span>
                      {x.minAgeHours > 0 && <span>{t("cleanup.olderThan", { hours: x.minAgeHours })}</span>}
                      <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "46ch" }} title={x.roots.join("; ")}>{x.roots[0]}</span>
                    </div>
                  </div>
                  <div className="size-cell">
                    <strong>{bytes(x.bytes)}</strong>
                    <span className="size-bar"><i style={{ width: `${(x.bytes / largest) * 100}%` }} /></span>
                  </div>
                  <button className="btn ghost small" disabled={!x.files} onClick={(e) => { e.stopPropagation(); setOpen(open === x.id ? null : x.id); }}>{open === x.id ? t("cleanup.hide") : t("cleanup.view")}</button>
                </div>
                {open === x.id && <FileList id={x.id} />}
              </div>
            ))}
          </div>
        </>
      )}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t("cleanup.confirmTitle")}
        footer={<><button className="btn ghost" onClick={() => setConfirm(false)}>{t("common.cancel")}</button><button className="btn danger" onClick={() => void clean()}>{t("cleanup.confirm")}</button></>}
      >
        <p>{t("cleanup.confirmBody", { files: files.toLocaleString(), size: bytes(size), areas: chosen.length })}</p>
        <ul className="muted" style={{ margin: 0 }}>{chosen.map((x) => <li key={x.id}>{t(`clean.${x.id}`)}: {bytes(x.bytes)}</li>)}</ul>
      </Dialog>
    </>
  );
}
