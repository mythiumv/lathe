import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { Dialog } from "../components/ui";
import { api } from "../lib/api";
import { bytes } from "../lib/format";
import { toast } from "../lib/store";
import type { ScanResult } from "../lib/types";

function FileList({ id }: { id: string }) {
  const [files, setFiles] = useState<{ path: string; size: number }[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void api.cleanupFiles(id).then(setFiles);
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

export function Cleanup() {
  const { t } = useTranslation();
  const [scan, setScan] = useState<ScanResult[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [running, setRunning] = useState(false);
  const run = async () => {
    setScanning(true);
    try {
      const r = await api.cleanupScan();
      setScan(r);
      setSel(new Set(r.filter((x) => x.safe && x.files > 0).map((x) => x.id)));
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
  return (
    <>
      <PageHeader title={t("cleanup.title")} lead={t("cleanup.lead")}>
        <div className="row">
          <button className="btn primary" onClick={() => void run()} disabled={scanning || running}>{scanning ? t("cleanup.scanning") : scan ? t("cleanup.rescan") : t("cleanup.scan")}</button>
          {scan && <span className="muted">{t("cleanup.selected", { size: bytes(size) })}</span>}
          {scan && <button className="btn danger" disabled={!sel.size || running} onClick={() => setConfirm(true)}>{t("cleanup.clean")}</button>}
        </div>
      </PageHeader>
      {!scan ? (
        <div className="panel empty">{scanning ? t("cleanup.scanning") : t("cleanup.empty")}</div>
      ) : (
        <div className="panel flush">
          {scan.map((x) => (
            <div key={x.id} className="tweak">
              <div className="tweak-head" style={{ cursor: "default" }}>
                <input type="checkbox" aria-label={t(`clean.${x.id}`)} checked={sel.has(x.id)} disabled={!x.files} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })} />
                <div className="grow">
                  <div className="tweak-title">{t(`clean.${x.id}`)}</div>
                  <div className="tweak-meta">
                    <span className="muted" style={{ fontSize: "0.85rem" }}>{t("cleanup.files", { count: x.files })}</span>
                    {x.minAgeHours > 0 && <span className="faint" style={{ fontSize: "0.8rem" }}>{t("cleanup.olderThan", { hours: x.minAgeHours })}</span>}
                    {x.safe && <span className="chip">{t("cleanup.safe")}</span>}
                  </div>
                  <div className="change-line">{x.roots.join("; ")}</div>
                </div>
                <strong style={{ fontVariantNumeric: "tabular-nums" }}>{bytes(x.bytes)}</strong>
                <button className="btn ghost small" disabled={!x.files} onClick={() => setOpen(open === x.id ? null : x.id)}>{open === x.id ? t("cleanup.hide") : t("cleanup.view")}</button>
              </div>
              {open === x.id && <FileList id={x.id} />}
            </div>
          ))}
        </div>
      )}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t("cleanup.confirmTitle")}
        footer={<><button className="btn ghost" onClick={() => setConfirm(false)}>{t("common.cancel")}</button><button className="btn danger" onClick={() => void clean()}>{t("cleanup.confirm")}</button></>}
      >
        <p>{t("cleanup.confirmBody", { files, size: bytes(size), areas: chosen.length })}</p>
        <ul className="muted" style={{ margin: 0 }}>{chosen.map((x) => <li key={x.id}>{t(`clean.${x.id}`)}: {bytes(x.bytes)}</li>)}</ul>
      </Dialog>
    </>
  );
}
