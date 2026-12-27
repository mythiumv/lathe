import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";
import { PageHeader } from "../App";
import { Dialog, EmptyState } from "../components/ui";
import { runBatch } from "../lib/actions";
import { api } from "../lib/api";
import { when } from "../lib/format";
import { itemName } from "../lib/apps";
import { matches } from "../lib/search";
import { toast, useApp } from "../lib/store";
import { saveText } from "../lib/files";
import { batches, rollbackPlan } from "../lib/history";
import type { LogEntry, NetEntry } from "../lib/types";

export function Activity() {
  const { t } = useTranslation();
  const states = useApp((s) => s.states);
  const busy = useApp((s) => !!s.busy);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [changes, setChanges] = useState<Record<string, { appliedAt: string }>>({});
  const [confirmAll, setConfirmAll] = useState(false);
  const [rollback, setRollback] = useState<number | null>(null);
  const tweaks = useApp((s) => s.tweaks);
  const history = useMemo(() => batches(log).slice(0, 30), [log]);
  const [query, setQuery] = useState("");
  const kind = (e: LogEntry) => t(`activity.kind.${e.kind}`, { defaultValue: e.kind });
  const message = (e: LogEntry) => (e.message === "applied" ? "" : t(`activity.msg.${e.message}`, { defaultValue: e.message }));
  const shown = log.filter((e) => matches(`${kind(e)} ${itemName(e.target)} ${e.target} ${message(e)}`, query));
  const exportLog = async () => {
    try {
      const text = shown.map((e) => [e.ts, kind(e), itemName(e.target), message(e)].join("\t")).join("\r\n");
      if (await saveText("lathe-activity.txt", "txt", text)) toast(t("toast.saved"), "success");
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const plan = rollback === null ? null : rollbackPlan(history, rollback, states);
  const names = (list: string[]) =>
    list.length > 3
      ? t("history.andMore", { names: list.slice(0, 3).map((id) => t(`tweak:${id}.name`)).join(", "), count: list.length - 3 })
      : list.map((id) => t(`tweak:${id}.name`)).join(", ");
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
      {history.length > 0 && (
        <section className="panel flush">
          <div style={{ padding: "calc(var(--s) * 4) calc(var(--s) * 5) 0" }}>
            <h2>{t("history.title")}</h2>
            <p className="muted" style={{ fontSize: "0.86rem" }}>{t("history.lead")}</p>
          </div>
          <table className="table">
            <tbody>
              {history.map((b, i) => (
                <tr key={b.id}>
                  <td className="faint" style={{ whiteSpace: "nowrap" }}>{when(b.ts)}</td>
                  <td style={{ wordBreak: "break-word" }}>
                    <div>{[b.applied.length && t("history.applied", { count: b.applied.length }), b.reverted.length && t("history.reverted", { count: b.reverted.length }), b.failed.length && t("history.failed", { count: b.failed.length })].filter(Boolean).join(" · ")}</div>
                    <div className="faint" style={{ fontSize: "0.8rem" }}>{names([...b.applied, ...b.reverted])}</div>
                  </td>
                  <td className="num"><button className="btn small" disabled={busy} onClick={() => setRollback(i)}>{t("history.rollback")}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section className="panel flush">
        <div className="row spread" style={{ padding: "calc(var(--s) * 4) calc(var(--s) * 5) 0" }}>
          <h2>{t("activity.log")}</h2>
          {log.length > 0 && (
            <div className="row">
              <input className="input" placeholder={t("activity.search")} aria-label={t("activity.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
              <button className="btn" disabled={!shown.length} onClick={() => void exportLog()}>{t("activity.export")}</button>
            </div>
          )}
        </div>
        {!shown.length ? <p className="muted" style={{ padding: "calc(var(--s) * 3) calc(var(--s) * 5) calc(var(--s) * 5)" }}>{t(log.length ? "activity.noMatch" : "activity.empty")}</p> : (
          <table className="table">
            <tbody>
              {shown.map((e, i) => (
                <tr key={i}>
                  <td className="faint" style={{ whiteSpace: "nowrap" }}>{when(e.ts)}</td>
                  <td><span className="chip" data-kind={e.kind}>{kind(e)}</span></td>
                  <td style={{ wordBreak: "break-word" }}>{itemName(e.target) !== e.target ? itemName(e.target) : <span className="mono" style={{ wordBreak: "break-all" }}>{e.target}</span>}</td>
                  <td className="muted" style={{ wordBreak: "break-word" }}>{message(e)}</td>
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
      <Dialog
        open={rollback !== null}
        onClose={() => setRollback(null)}
        title={t("history.confirmTitle")}
        footer={<>
          <button className="btn ghost" onClick={() => setRollback(null)}>{t("common.cancel")}</button>
          <button
            className="btn primary"
            disabled={!plan || (!plan.apply.length && !plan.revert.length)}
            onClick={() => {
              setRollback(null);
              if (plan) void runBatch(plan.apply, plan.revert, { allowDangerous: plan.apply.some((id) => tweaks.find((x) => x.id === id)?.risk === "dangerous") });
            }}
          >{t("history.rollback")}</button>
        </>}
      >
        {plan && (plan.apply.length || plan.revert.length ? (
          <>
            <p>{t("history.confirmBody", { when: rollback !== null ? when(history[rollback].ts) : "" })}</p>
            {plan.revert.length > 0 && <p className="muted">{t("history.willRevert", { count: plan.revert.length })}: {names(plan.revert)}</p>}
            {plan.apply.length > 0 && <p className="muted">{t("history.willApply", { count: plan.apply.length })}: {names(plan.apply)}</p>}
          </>
        ) : <p>{t("history.nothing")}</p>)}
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
