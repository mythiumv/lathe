import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { Switch } from "../components/ui";
import { api } from "../lib/api";
import { toast } from "../lib/store";
import type { StartupEntry } from "../lib/types";

export function Startup() {
  const { t } = useTranslation();
  const [list, setList] = useState<StartupEntry[] | null>(null);
  const load = () => void api.startupList().then(setList).catch((e) => toast(String(e), "error"));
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
  return (
    <>
      <PageHeader title={t("startup.title")} lead={t("startup.lead")}>
        <p className="faint" style={{ fontSize: "0.85rem" }}>{t("startup.impactNote")}</p>
      </PageHeader>
      {!list ? (
        <div className="panel empty">{t("startup.loading")}</div>
      ) : !list.length ? (
        <div className="panel empty">{t("startup.empty")}</div>
      ) : (
        <div className="panel flush">
          {list.map((e) => (
            <div key={e.id} className="tweak">
              <div className="tweak-head" style={{ cursor: "default" }}>
                <div className="grow">
                  <div className="tweak-title">{e.name}</div>
                  <div className="change-line">{e.command}</div>
                  <div className="tweak-meta">
                    <span className="chip">{t(`startup.source.${e.source}`)}</span>
                    <span className={`risk risk-${e.impact === "high" ? "advanced" : e.impact === "medium" ? "moderate" : "safe"}`}>{t("startup.impact")}: {t(`startup.impact.${e.impact}`)}</span>
                    <span className="faint" style={{ fontSize: "0.78rem" }}>{e.location}</span>
                  </div>
                </div>
                <Switch checked={e.enabled} label={e.name} onChange={() => void toggle(e)} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
