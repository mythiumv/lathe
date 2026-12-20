import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";
import { PageHeader } from "../App";
import { Dialog, EmptyState } from "../components/ui";
import { runBatch } from "../lib/actions";
import { api } from "../lib/api";
import { when } from "../lib/format";
import { useApp } from "../lib/store";
import type { LogEntry, NetEntry } from "../lib/types";

export function Activity() {
  const { t } = useTranslation();
  const states = useApp((s) => s.states);
  const busy = useApp((s) => !!s.busy);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [changes, setChanges] = useState<Record<string, { appliedAt: string }>>({});
  const [confirmAll, setConfirmAll] = useState(false);
  useEffect(() => {
    void api.activityLog(1000).then(setLog);
    void api.changeLog().then(setChanges);
  }, [states]);
  const ids = Object.keys(changes);
  return (
    <>
      <PageHeader title={t("activity.title")} lead={t("activity.lead")} />
      <section className="panel flush">
        <div className="row spread" style={{ padding: "calc(var(--s) * 4) calc(var(--s) * 5)" }}>
          <div>
            <h2>{t("activity.changes")}</h2>
            <p className="muted" style={{ fontSize: "0.86rem" }}>{t("activity.changesLead")}</p>
          </div>
          <button className="btn" disabled={!ids.length || busy} onClick={() => setConfirmAll(true)}>{t("activity.revertAll")}</button>
        </div>
        {!ids.length && <p className="muted" style={{ padding: "0 calc(var(--s) * 5) calc(var(--s) * 5)" }}>{t("activity.noChanges")}</p>}
        <table className="table">
          <tbody>
            {ids.map((id) => (
              <tr key={id}>
                <td>{t(`tweak:${id}.name`)}<div className="faint mono">{id}</div></td>
                <td className="faint">{when(changes[id].appliedAt)}</td>
                <td className="num"><button className="btn small" disabled={busy} onClick={() => void runBatch([], [id])}>{t("activity.revert")}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="panel flush">
        <h2 style={{ padding: "calc(var(--s) * 4) calc(var(--s) * 5) 0" }}>{t("activity.log")}</h2>
        {!log.length ? <p className="muted" style={{ padding: "calc(var(--s) * 3) calc(var(--s) * 5) calc(var(--s) * 5)" }}>{t("activity.empty")}</p> : (
          <table className="table">
            <tbody>
              {log.map((e, i) => (
                <tr key={i}>
                  <td className="faint" style={{ whiteSpace: "nowrap" }}>{when(e.ts)}</td>
                  <td><span className="chip" data-kind={e.kind}>{t(`activity.kind.${e.kind}`, { defaultValue: e.kind })}</span></td>
                  <td style={{ wordBreak: "break-word" }}>{t(`tweak:${e.target}.name`, { defaultValue: "" }) || <span className="mono" style={{ wordBreak: "break-all" }}>{e.target}</span>}</td>
                  <td className="muted" style={{ wordBreak: "break-word" }}>{e.message === "applied" ? "" : t(`activity.msg.${e.message}`, { defaultValue: e.message })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <Dialog
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        title={t("activity.revertAllTitle", { count: ids.length })}
        footer={<><button className="btn ghost" onClick={() => setConfirmAll(false)}>{t("common.cancel")}</button><button className="btn primary" onClick={() => { setConfirmAll(false); void runBatch([], ids); }}>{t("activity.revertAll")}</button></>}
      >
        <p>{t("activity.revertAllBody")}</p>
      </Dialog>
    </>
  );
}

export function Network() {
  const { t } = useTranslation();
  const [log, setLog] = useState<NetEntry[]>([]);
  useEffect(() => void api.networkLog().then(setLog), []);
  return (
    <>
      <PageHeader title={t("network.title")} lead={t("network.lead")} />
      <section className="panel flush">
        {!log.length ? <EmptyState icon={Globe} title={t("network.empty")} body={t("network.emptyBody")} /> : (
          <table className="table">
            <tbody>
              {log.map((e, i) => (
                <tr key={i}>
                  <td className="faint" style={{ whiteSpace: "nowrap" }}>{when(e.ts)}</td>
                  <td>{e.purpose}</td>
                  <td className="mono" style={{ wordBreak: "break-all" }}>{e.method} {e.url}</td>
                  <td className="muted">{e.result}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
