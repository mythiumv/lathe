import { Rocket } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { EmptyState, Switch } from "../components/ui";
import { api } from "../lib/api";
import { toast } from "../lib/store";
import type { StartupEntry } from "../lib/types";

export function Startup() {
  const { t } = useTranslation();
  const [list, setList] = useState<StartupEntry[] | null>(null);
  const [tasksLoading, setTasksLoading] = useState(true);
  const load = () => {
    // Registry and folder entries are instant; scheduled tasks need PowerShell, so they arrive after.
    // Keep tasks if they arrived first.
    void api
      .startupList()
      .then((entries) => setList((l) => [...entries, ...(l ?? []).filter((x) => x.source === "task")]))
      .catch((e) => toast(String(e), "error"));
    setTasksLoading(true);
    void api
      .startupTasks()
      .then((tasks) => setList((l) => [...(l ?? []).filter((x) => x.source !== "task"), ...tasks]))
      .catch((e) => toast(String(e), "error"))
      .finally(() => setTasksLoading(false));
  };
  useEffect(load, []);
  const toggle = async (e: StartupEntry) => {
    setList((l) => l?.map((x) => (x.id === e.id ? { ...x, enabled: !x.enabled } : x)) ?? null);
    try {
      await api.startupSet(e.id, !e.enabled);
    } catch (err) {
      toast(String(err), "error");
      load();
    }
  };
  const enabled = list?.filter((x) => x.enabled).length ?? 0;
  return (
    <>
      <PageHeader title={t("startup.title")} lead={t("startup.lead")} />
      {!list ? (
        <EmptyState icon={Rocket} busy title={t("startup.loading")} />
      ) : !list.length && !tasksLoading ? (
        <EmptyState icon={Rocket} title={t("startup.empty")} />
      ) : (
        <>
          <div className="row spread">
            <span className="muted">{t("startup.count", { enabled, total: list.length })}</span>
            <span className="faint" style={{ fontSize: "0.82rem" }}>{tasksLoading ? t("startup.tasksLoading") : t("startup.impactNote")}</span>
          </div>
          <div className="panel flush">
            {list.map((e) => (
              <div key={e.id} className="tweak" data-applied={e.enabled}>
                <div className="tweak-head" style={{ cursor: "default" }}>
                  <span className="app-mono" aria-hidden>{e.name.slice(0, 1).toUpperCase()}</span>
                  <div className="grow">
                    <div className="tweak-title">{e.name}</div>
                    <div className="change-line" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={e.command}>{e.command}</div>
                    <div className="tweak-meta">
                      <span className={`risk risk-${e.impact === "high" ? "advanced" : e.impact === "medium" ? "moderate" : "safe"}`}>{t("startup.impact")}: {t(`startup.impact.${e.impact}`)}</span>
                      <span>{t(`startup.source.${e.source}`)}</span>
                    </div>
                  </div>
                  <Switch checked={e.enabled} label={e.name} onChange={() => void toggle(e)} />
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
