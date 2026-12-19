import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { EMPTY_FILTERS, FilterBar, TweakList, useFiltered } from "../components/TweakList";
import { Ring } from "../components/ui";
import { queue, recommendedIn, runBatch } from "../lib/actions";
import { CATEGORIES } from "../lib/categories";
import { getState, useApp } from "../lib/store";

export function Category({ id, focus, scrollRef }: { id: string; focus?: string; scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation();
  const tweaks = useApp((s) => s.tweaks);
  const states = useApp((s) => s.states);
  const busy = useApp((s) => !!s.busy);
  const ready = useApp((s) => s.statesReady);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const list = useMemo(() => tweaks.filter((tw) => tw.category === id), [tweaks, id]);
  const compatible = list.filter((tw) => tw.osOk && tw.hwOk);
  const applied = compatible.filter((tw) => states[tw.id] === "applied").length;
  const shown = useFiltered(list, focus ? { ...filters, showIncompatible: true } : filters);
  const rec = useMemo(() => recommendedIn(id), [id, states]); // eslint-disable-line react-hooks/exhaustive-deps
  const Icon = CATEGORIES.find((c) => c.id === id)?.icon;
  const applyRecommended = () => {
    const ids = rec.map((r) => r.id);
    if (getState().settings.applyMode === "instant") void runBatch(ids, [], { restorePoint: getState().settings.restoreBeforeBatch });
    else queue(ids);
  };
  return (
    <>
      <PageHeader
        title={t(`cat.${id}`)}
        lead={t(`cat.${id}.desc`)}
        icon={Icon && (
          <span className="title-ring">
            <Ring value={ready ? applied : 0} total={compatible.length} size={52} stroke={3.5} />
            <motion.span layoutId={`cat-icon-${id}`} className="title-ring-icon"><Icon size={22} /></motion.span>
          </span>
        )}
      >
        <div className="row spread">
          <span className="muted">{ready ? t("category.applied", { applied, total: compatible.length }) : t("home.checking")}</span>
          <div className="row">
            <span className="faint" style={{ fontSize: "0.85rem" }}>{rec.length ? t("category.recommendedHint", { count: rec.length }) : t("category.noneRecommended")}</span>
            <button className="btn primary" disabled={!rec.length || busy} onClick={applyRecommended}>{t("category.applyRecommended")}</button>
          </div>
        </div>
      </PageHeader>
      <FilterBar value={filters} onChange={setFilters} />
      <TweakList tweaks={shown} scrollRef={scrollRef} focus={focus} />
    </>
  );
}
