import { Package } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { Dialog, EmptyState } from "../components/ui";
import { runApps } from "../lib/actions";
import { api } from "../lib/api";
import { selectionActions } from "../lib/apps";
import { matches } from "../lib/search";
import { useApp } from "../lib/store";
import type { AppEntry, AppUpdate } from "../lib/types";

export function Apps() {
  const { t } = useTranslation();
  const busy = useApp((s) => !!s.busy);
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [installed, setInstalled] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [updates, setUpdates] = useState<AppUpdate[]>([]);
  // Extra information: when winget cannot list updates, the page works as before.
  const loadUpdates = () => void api.appsUpdates().then(setUpdates, () => setUpdates([]));

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([api.listApps(), api.appsInstalled()])
      .then(([a, i]) => { setApps(a); setInstalled(i); })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); loadUpdates(); }, []);

  const groups = useMemo(() => {
    const shown = apps.filter((a) => matches(`${a.name} ${a.desc}`, query));
    const cats = [...new Set(apps.map((a) => a.category))];
    return cats.map((c) => ({ id: c, items: shown.filter((a) => a.category === c) })).filter((g) => g.items.length);
  }, [apps, query]);

  const sel = [...picked];
  const act = selectionActions(sel, installed);
  const toggle = (ids: string[], on: boolean) => setPicked((p) => { const n = new Set(p); for (const id of ids) on ? n.add(id) : n.delete(id); return n; });
  const run = async (action: "install" | "update" | "uninstall", ids: string[]) => {
    const next = await runApps(action, ids);
    // null: a dry run, or nothing ran. Keep the selection then.
    if (!next) return;
    setInstalled(next);
    setPicked(new Set());
    loadUpdates();
  };
  const name = (id: string) => apps.find((a) => a.id === id)?.name ?? id;

  return (
    <>
      <PageHeader title={t("apps.title")} lead={t("apps.lead")} />
      {error ? (
        <EmptyState icon={Package} title={t("apps.unavailable")} body={error}>
          <button className="btn" onClick={load}>{t("apps.retry")}</button>
        </EmptyState>
      ) : loading ? (
        <EmptyState icon={Package} title={t("home.checking")} busy />
      ) : (
        <>
          {updates.length > 0 && (
            <section className="panel row" role="status">
              <span className="grow">{t("apps.updates", { count: updates.length })}</span>
              <button className="btn" disabled={busy} onClick={() => void run("update", updates.map((u) => u.id))}>{t("apps.updateAll")}</button>
            </section>
          )}
          <div className="panel flush">
            <div className="row" style={{ padding: "calc(var(--s) * 3) calc(var(--s) * 5)" }}>
              <input className="input grow" placeholder={t("apps.search")} aria-label={t("apps.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {groups.length === 0 && <div className="empty muted">{t("apps.noMatch")}</div>}
            {groups.map((g) => {
              const on = g.items.filter((x) => picked.has(x.id)).length;
              return (
                <div key={g.id} role="group" aria-label={t(`apps.cat.${g.id}`)}>
                  <div className="wizard-group">
                    <span className="grow">{t(`apps.cat.${g.id}`)}</span>
                    <span className="faint">{on}/{g.items.length}</span>
                    <button className="btn ghost small" onClick={() => toggle(g.items.map((x) => x.id), on < g.items.length)}>
                      {t(on < g.items.length ? "wizard.selectAll" : "wizard.selectNone")}
                    </button>
                  </div>
                  {g.items.map((x) => {
                    const u = updates.find((u) => u.id === x.id);
                    return (
                    <label key={x.id} className="tweak" style={{ display: "flex", gap: "calc(var(--s) * 3)", padding: "calc(var(--s) * 3) calc(var(--s) * 5)", cursor: "pointer" }}>
                      <input type="checkbox" className="check" checked={picked.has(x.id)} onChange={(e) => toggle([x.id], e.target.checked)} />
                      <div className="grow">
                        <span className="tweak-title">{x.name}</span>
                        <div className="tweak-desc">{x.desc}</div>
                      </div>
                      {u && <span className="chip" style={{ color: "var(--c-accent)" }}>{t("apps.updateTo", { from: u.from, to: u.to })}</span>}
                      {installed.includes(x.id) && <span className="chip">{t("apps.installed")}</span>}
                    </label>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <div className="sticky-actions">
            <span className="muted grow">{t("apps.selected", { count: picked.size })}</span>
            <button className="btn primary" disabled={busy || !act.install.length} onClick={() => void run("install", act.install)}>{t("apps.install")}</button>
            <button className="btn" disabled={busy || !act.update.length} onClick={() => void run("update", act.update)}>{t("apps.update")}</button>
            <button className="btn danger" disabled={busy || !act.uninstall.length} onClick={() => setConfirm(true)}>{t("apps.uninstall")}</button>
          </div>
        </>
      )}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t("apps.uninstallTitle")}
        footer={<><button className="btn ghost" onClick={() => setConfirm(false)}>{t("common.cancel")}</button><button className="btn danger" onClick={() => { setConfirm(false); void run("uninstall", act.uninstall); }}>{t("apps.uninstall")}</button></>}
      >
        <p className="muted">{t("apps.uninstallBody")}</p>
        <ul>{act.uninstall.map((id) => <li key={id}>{name(id)}</li>)}</ul>
      </Dialog>
    </>
  );
}
