import { useVirtualizer } from "@tanstack/react-virtual";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ChevronDown, Cpu, LogOut, SearchX, Power, RefreshCw, Wrench } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toggleTweak } from "../lib/actions";
import { matches } from "../lib/search";
import { useApp } from "../lib/store";
import type { Action, Risk, Tweak } from "../lib/types";
import { EmptyState, RiskBadge, Switch } from "./ui";

type Tr = (k: string, o?: Record<string, unknown>) => string;

function describe(a: Action, t: Tr): string[] {
  switch (a.type) {
    case "reg":
      return [a.set ? t("action.reg.set", { path: a.path, name: a.name || "(Default)", value: `${a.set.kind.toUpperCase()} ${JSON.stringify(a.set.value)}` }) : t("action.reg.delete", { path: a.path, name: a.name })];
    case "service":
      return [t("action.service", { name: a.name, start: a.start })];
    case "task":
      return [t("action.task", { path: a.path })];
    case "appx":
      return [t("action.appx", { package: a.package })];
    case "driver":
      return [t("action.driver", { vendor: a.vendor === "amd" ? "AMD" : "NVIDIA", setting: a.setting, value: a.value })];
    case "cmd":
      return [t("action.cmd", { cmd: a.apply }), t("action.cmdRevert", { cmd: a.revert })];
  }
}

function compat(tw: Tweak, t: Tr) {
  const fam = tw.os.win10 && tw.os.win11 ? t("os.both") : tw.os.win11 ? t("os.w11") : t("os.w10");
  const parts = [fam];
  if (tw.os.minBuild) parts.push(t("os.minBuild", { build: tw.os.minBuild }));
  if (tw.os.maxBuild) parts.push(t("os.maxBuild", { build: tw.os.maxBuild }));
  return parts.join(", ");
}

export function RebootIcon({ kind }: { kind: Tweak["reboot"] }) {
  const Icon = kind === "reboot" ? Power : kind === "signout" ? LogOut : RefreshCw;
  return <Icon size={13} />;
}

export const TweakRow = memo(function TweakRow({ tweak, open, onOpen }: { tweak: Tweak; open: boolean; onOpen: () => void }) {
  const { t } = useTranslation();
  const state = useApp((s) => s.states[tweak.id]);
  const queued = useApp((s) => s.pending[tweak.id]);
  const busy = useApp((s) => !!s.busy);
  const applied = state === "applied" || state === "partial";
  const shown = queued ? queued === "apply" : applied;
  const ready = useApp((s) => s.statesReady);
  const disabled = !ready || !tweak.osOk || state === "unavailable" || busy;
  const name = t(`tweak:${tweak.id}.name`);
  const hw = tweak.hw && [tweak.hw.cpu, tweak.hw.gpu, tweak.hw.chassis].filter(Boolean).join(", ");
  return (
    <div className="tweak" id={`tweak-${tweak.id}`} data-applied={applied}>
      {/* The whole row opens details for mouse users; keyboard users get the chevron button. */}
      <div className="tweak-head" onClick={onOpen}>
        <div className="grow">
          <div className="tweak-title">{name}</div>
          <div className="tweak-desc">{t(`tweak:${tweak.id}.desc`)}</div>
          {tweak.risk === "dangerous" && (
            <div className="tweak-desc" style={{ color: "var(--c-danger)", display: "flex", gap: 6, alignItems: "flex-start", marginTop: 4 }}>
              <AlertTriangle size={14} style={{ marginTop: 3 }} /> {t(`tweak:${tweak.id}.warn`)}
            </div>
          )}
          <div className="tweak-meta">
            <RiskBadge risk={tweak.risk} />
            {state && state !== "notapplied" && state !== "applied" && <span className="chip">{t(`state.${state}`)}</span>}
            {queued && <span className="chip" style={{ color: "var(--c-warning)" }}>{t(queued === "apply" ? "tweak.queuedApply" : "tweak.queuedRevert")}</span>}
            {tweak.reboot !== "none" && <span className="meta-item"><RebootIcon kind={tweak.reboot} /> {t(`reboot.${tweak.reboot}`)}</span>}
            {hw && <span className="meta-item"><Cpu size={13} /> {hw}</span>}
            {!tweak.osOk && <span className="meta-item">{t("tweak.incompatible")}</span>}
          </div>
        </div>
        <button
          className="tweak-expand" aria-expanded={open} aria-controls={`tweak-body-${tweak.id}`}
          aria-label={`${t("tweak.details")}: ${name}`} onClick={(e) => { e.stopPropagation(); onOpen(); }}
        >
          <motion.span animate={{ rotate: open ? 180 : 0 }} style={{ display: "flex" }} aria-hidden>
            <ChevronDown size={18} />
          </motion.span>
        </button>
        <Switch checked={shown} queued={!!queued} disabled={disabled} label={t("tweak.toggle", { name })} onChange={() => toggleTweak(tweak)} />
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: "hidden" }}>
            <dl className="tweak-body" id={`tweak-body-${tweak.id}`}>
              {tweak.risk === "dangerous" && (
                <div className="warn-box">
                  <AlertTriangle size={18} />
                  <div>
                    <strong>{t("danger.consequence")}</strong>
                    <p>{t(`tweak:${tweak.id}.warn`)}</p>
                  </div>
                </div>
              )}
              <div>
                <dt>{t("tweak.changes")}</dt>
                <dd>
                  {tweak.actions.flatMap((a) => describe(a, t as unknown as Tr)).map((line, i) => (
                    <div className="change-line" key={i}>{line}</div>
                  ))}
                </dd>
              </div>
              <div className="row" style={{ alignItems: "flex-start", gap: "calc(var(--s) * 8)" }}>
                <div>
                  <dt>{t("tweak.compat")}</dt>
                  <dd>{compat(tweak, t as unknown as Tr)}</dd>
                </div>
                {hw && (
                  <div>
                    <dt>{t("tweak.hw")}</dt>
                    <dd>{hw}</dd>
                  </div>
                )}
                <div>
                  <dt>{t("tweak.effect")}</dt>
                  <dd>{t(`reboot.${tweak.reboot}`)}</dd>
                </div>
              </div>
              <div>
                <dt>{t("tweak.verified")}</dt>
                <dd className="muted">{tweak.verified}</dd>
              </div>
              {tweak.vendorTool && (
                <div className="note-box"><Wrench size={16} /> {t("tweak.vendorTool")}: {tweak.vendorTool}</div>
              )}
            </dl>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

export interface Filters {
  query: string;
  risks: Risk[];
  state: "all" | "applied" | "notapplied";
  showIncompatible: boolean;
}

export const EMPTY_FILTERS: Filters = { query: "", risks: [], state: "all", showIncompatible: false };

export function useFiltered(tweaks: Tweak[], f: Filters) {
  const { t } = useTranslation();
  const states = useApp((s) => s.states);
  return useMemo(() => {
    return tweaks.filter((tw) => {
      if (!f.showIncompatible && (!tw.osOk || !tw.hwOk)) return false;
      if (f.risks.length && !f.risks.includes(tw.risk)) return false;
      const applied = states[tw.id] === "applied";
      if (f.state === "applied" && !applied) return false;
      if (f.state === "notapplied" && applied) return false;
      return matches(`${t(`tweak:${tw.id}.name`)} ${t(`tweak:${tw.id}.desc`)} ${tw.id} ${tw.tags.join(" ")}`, f.query);
    });
  }, [tweaks, f, states, t]);
}

/** Virtualized list; rows measure themselves so expanded details work. */
export function TweakList({ tweaks, scrollRef, focus }: { tweaks: Tweak[]; scrollRef: React.RefObject<HTMLElement | null>; focus?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(focus ?? null);
  const listRef = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({
    count: tweaks.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 96,
    overscan: 8,
    scrollMargin: listRef.current?.offsetTop ?? 0,
    getItemKey: (i) => tweaks[i].id,
  });
  useEffect(() => {
    if (!focus) return;
    const i = tweaks.findIndex((x) => x.id === focus);
    if (i >= 0) {
      setOpen(focus);
      requestAnimationFrame(() => v.scrollToIndex(i, { align: "center" }));
    }
  }, [focus, tweaks, v]);
  if (!tweaks.length) return <EmptyState icon={SearchX} title={t("list.empty")} body={t("list.emptyHint")} />;
  return (
    <div ref={listRef} className="panel flush" style={{ position: "relative", height: v.getTotalSize() }}>
      {v.getVirtualItems().map((item) => {
        const tw = tweaks[item.index];
        return (
          <div
            key={item.key}
            data-index={item.index}
            ref={v.measureElement}
            style={{ position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${item.start - v.options.scrollMargin}px)` }}
          >
            <TweakRow tweak={tw} open={open === tw.id} onOpen={() => setOpen(open === tw.id ? null : tw.id)} />
          </div>
        );
      })}
    </div>
  );
}

export function FilterBar({ value, onChange }: { value: Filters; onChange: (f: Filters) => void }) {
  const { t } = useTranslation();
  const risks: Risk[] = ["safe", "moderate", "advanced"];
  return (
    <div className="row">
      <input className="input grow" style={{ maxWidth: 320 }} placeholder={t("filter.search")} aria-label={t("filter.search")} value={value.query} onChange={(e) => onChange({ ...value, query: e.target.value })} />
      <div className="row" style={{ gap: 6 }} role="group" aria-label={t("filter.risk")}>
        {risks.map((r) => (
          <button key={r} className="chip" aria-pressed={value.risks.includes(r)} onClick={() => onChange({ ...value, risks: value.risks.includes(r) ? value.risks.filter((x) => x !== r) : [...value.risks, r] })}>
            {t(`risk.${r}`)}
          </button>
        ))}
      </div>
      <div className="row" style={{ gap: 6 }} role="group" aria-label={t("filter.state")}>
        {(["all", "applied", "notapplied"] as const).map((s) => (
          <button key={s} className="chip" aria-pressed={value.state === s} onClick={() => onChange({ ...value, state: s })}>
            {t(s === "all" ? "filter.all" : s === "applied" ? "filter.applied" : "filter.notApplied")}
          </button>
        ))}
      </div>
      <button className="chip" aria-pressed={value.showIncompatible} onClick={() => onChange({ ...value, showIncompatible: !value.showIncompatible })}>
        {t("filter.showIncompatible")}
      </button>
    </div>
  );
}
