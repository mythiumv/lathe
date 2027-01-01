import { AnimatePresence, motion } from "motion/react";
import { Gamepad2,
  Activity, CircleAlert, CircleCheck, Gauge, Home, Info, LayoutGrid, Network, Package, Palette, Rocket, Search, Settings, ShieldAlert, Sparkles, Timer, Trash2, X,
} from "lucide-react";

const TOAST_ICONS = { info: Info, success: CircleCheck, error: CircleAlert };
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { applyPending } from "../lib/actions";
import { api } from "../lib/api";
import { itemName } from "../lib/apps";
import { CATEGORIES } from "../lib/categories";
import { matches } from "../lib/search";
import { navigate, saveSettings, setState, toast, useApp, type Page, type PageName } from "../lib/store";
import type { Change } from "../lib/types";
import { BUILTIN_THEMES } from "../theme/registry";
import { Dialog, Ring } from "./ui";

const TOOLS: { name: PageName; icon: typeof Home; key: string }[] = [
  { name: "cleanup", icon: Trash2, key: "nav.cleanup" },
  { name: "startup", icon: Rocket, key: "nav.startup" },
  { name: "monitor", icon: Activity, key: "nav.monitor" },
  { name: "benchmark", icon: Timer, key: "nav.benchmark" },
  { name: "apps", icon: Package, key: "nav.apps" },
  { name: "games", icon: Gamepad2, key: "nav.games" },
];

function NavItem({ page, icon: Icon, label, count, current, danger }: { page: Page; icon: typeof Home; label: string; count?: [number, number]; current: boolean; danger?: boolean }) {
  return (
    <button className={`nav-item${danger ? " danger" : ""}`} title={label} aria-current={current ? "page" : undefined} onClick={() => navigate(page)}>
      {current && <motion.span layoutId="nav-pill" className="pill" />}
      <Icon size={18} />
      <span className="nav-label">{label}</span>
      {count && count[1] > 0 && (
        <span className="nav-count" title={`${count[0]} / ${count[1]}`}>
          {count[0] > 0 && <span>{count[0]}</span>}
          <Ring value={count[0]} total={count[1]} size={15} stroke={2.25} />
        </span>
      )}
    </button>
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  const page = useApp((s) => s.page);
  const tweaks = useApp((s) => s.tweaks);
  const states = useApp((s) => s.states);
  const counts = useMemo(() => {
    const c: Record<string, [number, number]> = {};
    for (const tw of tweaks) {
      if (!tw.osOk || !tw.hwOk || tw.risk === "dangerous") continue;
      const e = (c[tw.category] ??= [0, 0]);
      e[1]++;
      if (states[tw.id] === "applied") e[0]++;
    }
    return c;
  }, [tweaks, states]);
  const statesReady = useApp((s) => s.statesReady);
  const is = (n: PageName, arg?: string) => page.name === n && (arg === undefined || page.arg === arg);
  const navRef = useRef<HTMLElement>(null);
  // In horizontal layouts (top tabs, dock) scrollbars are hidden, so the mouse wheel scrolls the bar sideways.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const onWheel = (e: WheelEvent) => {
      const cs = getComputedStyle(nav);
      if (cs.flexDirection !== "row" || nav.scrollWidth <= nav.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      nav.scrollBy({ left: cs.direction === "rtl" ? -e.deltaY : e.deltaY });
    };
    nav.addEventListener("wheel", onWheel, { passive: false });
    return () => nav.removeEventListener("wheel", onWheel);
  }, []);
  // Keep the current page's tab visible in a horizontal bar.
  useEffect(() => {
    const nav = navRef.current;
    if (nav && getComputedStyle(nav).flexDirection === "row") nav.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [page.name, page.arg]);
  return (
    <>
    <nav className="sidebar" aria-label="Main" ref={navRef}>
      <div className="brand" data-tauri-drag-region>
        <img src="/icon.svg" alt="" />
        <span>{t("app.name")}</span>
      </div>
      <button className="search-btn" title={t("nav.search")} onClick={() => setState({ paletteOpen: true })}>
        <Search size={18} />
        <span>{t("nav.search")}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="nav-group">
        <NavItem page={{ name: "home" }} icon={Home} label={t("nav.home")} current={is("home")} />
        <NavItem page={{ name: "wizard" }} icon={Sparkles} label={t("nav.wizard")} current={is("wizard")} />
      </div>
      <div className="nav-group nav-tweaks">
        <div className="nav-group-label">{t("nav.tweaks")}</div>
        {CATEGORIES.filter((c) => counts[c.id]).map((c) => (
          <NavItem key={c.id} page={{ name: "category", arg: c.id }} icon={c.icon} label={t(`cat.${c.id}`)} count={statesReady ? (counts[c.id] as [number, number]) : undefined} current={is("category", c.id)} />
        ))}
        <NavItem page={{ name: "danger" }} icon={ShieldAlert} label={t("nav.danger")} current={is("danger")} danger />
      </div>
      <div className="nav-group">
        <div className="nav-group-label">{t("nav.tools")}</div>
        {TOOLS.map((x) => (
          <NavItem key={x.name} page={{ name: x.name }} icon={x.icon} label={t(x.key)} current={is(x.name)} />
        ))}
      </div>
      <div className="nav-spacer" />
      <div className="nav-group">
        <NavItem page={{ name: "themes" }} icon={Palette} label={t("nav.themes")} current={is("themes")} />
        <NavItem page={{ name: "activity" }} icon={LayoutGrid} label={t("nav.activity")} current={is("activity")} />
        <NavItem page={{ name: "network" }} icon={Network} label={t("nav.network")} current={is("network")} />
        <NavItem page={{ name: "settings" }} icon={Settings} label={t("nav.settings")} current={is("settings")} />
      </div>
    </nav>
    {/* After the nav in the DOM so it comes after the sidebar links in Tab order. */}
    <SidebarResizer />
    </>
  );
}

export function PendingTray() {
  const { t } = useTranslation();
  const pending = useApp((s) => s.pending);
  const busy = useApp((s) => s.busy);
  const settings = useApp((s) => s.settings);
  const [review, setReview] = useState(false);
  const [plan, setPlan] = useState<Record<string, Change[]> | null>(null);
  const [recorded, setRecorded] = useState<Set<string>>(new Set());
  const ids = Object.keys(pending);
  useEffect(() => {
    if (!review) return;
    setPlan(null);
    const apply = ids.filter((id) => pending[id] === "apply");
    api.planTweaks(apply).then(setPlan, (e) => {
      toast(String(e), "error");
      setPlan({});
    });
    void api.changeLog().then((log) => setRecorded(new Set(Object.keys(log))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review]);
  // Smart Optimize shows its own progress when it applies.
  const onWizard = useApp((s) => s.page.name === "wizard");
  const show = ids.length > 0 || (!!busy && !(onWizard && busy.onWizard));
  return (
    <>
      <AnimatePresence>
        {show && (
          <motion.div className="tray" role="region" aria-label={t("tray.title")} initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}>
            {busy ? (
              <div className="grow" aria-live="polite">
                <div className="row spread">
                  <strong>{busy.label}</strong>
                  <span className="muted">{t("busy.progress", { done: busy.done, total: busy.total })}</span>
                </div>
                <div className="progress" style={{ marginTop: 8 }}>
                  <motion.div animate={{ width: `${(busy.done / Math.max(1, busy.total)) * 100}%` }} />
                </div>
                {busy.current && <div className="faint" style={{ fontSize: "0.8rem", marginTop: 4 }}>{itemName(busy.current)}</div>}
              </div>
            ) : (
              <>
                <div className="grow">
                  <strong>{t("tray.count", { count: ids.length })}</strong>
                  {settings.dryRun && <div className="faint" style={{ fontSize: "0.8rem" }}>{t("settings.dryRun")}</div>}
                </div>
                <button className="btn ghost" onClick={() => setState({ pending: {} })}>{t("tray.clear")}</button>
                <button className="btn" onClick={() => setReview(true)}>{t("tray.review")}</button>
                <button className="btn primary" onClick={() => void applyPending()}>{t(settings.dryRun ? "tray.applyDry" : "tray.apply")}</button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <Dialog
        open={review}
        onClose={() => setReview(false)}
        title={t("tray.diffTitle")}
        wide
        footer={
          <>
            <button className="btn ghost" onClick={() => setReview(false)}>{t("common.cancel")}</button>
            <button className="btn primary" onClick={() => { setReview(false); void applyPending(); }} disabled={!ids.length}>{t(settings.dryRun ? "tray.applyDry" : "tray.apply")}</button>
          </>
        }
      >
        {settings.dryRun && <div className="note-box">{t("tray.dryRunOn")}</div>}
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" className="check" checked={settings.restoreBeforeBatch} onChange={(e) => void saveSettings({ restoreBeforeBatch: e.target.checked })} />
          {t("tray.restorePoint")}
        </label>
        {ids.map((id) => (
          <div key={id}>
            <div className="row spread">
              <strong>{t(`tweak:${id}.name`)}</strong>
              <span className="chip">{t(pending[id] === "apply" ? "tweak.queuedApply" : "tweak.queuedRevert")}</span>
            </div>
            {pending[id] === "revert" ? (
              <p className="muted" style={{ fontSize: "0.85rem" }}>{t(recorded.has(id) ? "tray.revertNote" : "tray.revertDefault")}</p>
            ) : !plan ? (
              <p className="faint">{t("tray.loading")}</p>
            ) : (
              <table className="diff">
                <thead><tr><th>{t("tweak.changes")}</th><th>{t("tray.from")}</th><th>{t("tray.to")}</th></tr></thead>
                <tbody>
                  {(plan[id] ?? []).map((c, i) => (
                    <tr key={i}><td className="mono">{c.target}</td><td className="mono">{c.from}</td><td className="mono to">{c.to}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ))}
      </Dialog>
    </>
  );
}

const SIDEBAR_MIN = 180;
const SIDEBAR_MAX = 360;

/** Drag handle on the sidebar's inner edge. Arrow keys resize, double-click returns to the theme's width. */
function SidebarResizer() {
  const { t } = useTranslation();
  const [width, setWidth] = useState<number | null>(null);
  const current = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sidebar-w")) || 248;
  const clamp = (w: number) => Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w)));
  const preview = (w: number) => document.documentElement.style.setProperty("--sidebar-w", `${w}px`);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const bar = document.querySelector(".sidebar")!.getBoundingClientRect();
    const onLeft = bar.left < window.innerWidth / 2; // physical side, so RTL and right-docked both work
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    document.documentElement.dataset.resizing = "";
    let w = current();
    const move = (ev: PointerEvent) => { w = clamp(onLeft ? ev.clientX - bar.left : bar.right - ev.clientX); preview(w); setWidth(w); };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      delete document.documentElement.dataset.resizing;
      setWidth(null);
      void saveSettings({ sidebarWidth: w });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 40 : 10;
    const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const onLeft = document.querySelector(".sidebar")!.getBoundingClientRect().left < window.innerWidth / 2;
    void saveSettings({ sidebarWidth: clamp(current() + dir * (onLeft ? step : -step)) });
  };
  return (
    <div
      className="sidebar-resizer" role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label={t("nav.resize")} aria-valuemin={SIDEBAR_MIN} aria-valuemax={SIDEBAR_MAX} aria-valuenow={width ?? Math.round(current())}
      onPointerDown={onPointerDown} onKeyDown={onKeyDown} onDoubleClick={() => void saveSettings({ sidebarWidth: null })}
    />
  );
}

interface Item { group: string; label: string; hint?: string; icon?: typeof Home; go: () => void }

export function CommandPalette() {
  const { t } = useTranslation();
  const open = useApp((s) => s.paletteOpen);
  const tweaks = useApp((s) => s.tweaks);
  const customThemes = useApp((s) => s.settings.customThemes);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setState((s) => ({ paletteOpen: !s.paletteOpen }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open) {
      returnFocus.current = document.activeElement as HTMLElement | null;
      setQ("");
      setSel(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    } else {
      // Navigating moves focus to the new page; otherwise go back to where the user was.
      const el = returnFocus.current;
      returnFocus.current = null;
      if (el?.isConnected) el.focus();
    }
  }, [open]);
  const items = useMemo<Item[]>(() => {
    const pages: Item[] = [
      ["home", "nav.home"], ["wizard", "nav.wizard"], ["cleanup", "nav.cleanup"], ["startup", "nav.startup"], ["monitor", "nav.monitor"],
      ["benchmark", "nav.benchmark"], ["danger", "nav.danger"], ["themes", "nav.themes"], ["settings", "nav.settings"], ["activity", "nav.activity"], ["network", "nav.network"], ["apps", "nav.apps"], ["games", "nav.games"],
    ].map(([n, k]) => ({ group: "pages", label: t(k), go: () => navigate({ name: n as PageName }) }));
    const cats: Item[] = CATEGORIES.map((c) => ({ group: "pages", label: t(`cat.${c.id}`), icon: c.icon, go: () => navigate({ name: "category", arg: c.id }) }));
    const settings: Item[] = ["settings.applyMode", "settings.dryRun", "settings.updates", "settings.maintenance", "settings.gallery", "settings.animations"].map((k) => ({
      group: "pages", label: t(k), hint: t("nav.settings"), go: () => navigate({ name: "settings" }),
    }));
    const tw: Item[] = tweaks.filter((x) => x.osOk).map((x) => ({
      group: "tweaks", label: t(`tweak:${x.id}.name`), hint: t(`cat.${x.category}`), icon: x.category === "danger" ? ShieldAlert : CATEGORIES.find((c) => c.id === x.category)?.icon,
      go: () => navigate(x.category === "danger" ? { name: "danger", focus: x.id } : { name: "category", arg: x.category, focus: x.id }),
    }));
    const th: Item[] = [...customThemes, ...BUILTIN_THEMES].map((x) => ({ group: "themes", label: x.name, go: () => navigate({ name: "themes", focus: x.id }) }));
    return [...pages, ...cats, ...settings, ...tw, ...th];
  }, [tweaks, customThemes, t]);
  const results = useMemo(() => {
    const r = q.trim() ? items.filter((i) => matches(`${i.label} ${i.hint ?? ""}`, q)) : items.filter((i) => i.group === "pages");
    return r.slice(0, 60);
  }, [q, items]);
  // Arrow keys can move the selection past the visible part of the list.
  useEffect(() => {
    document.getElementById(`pal-${sel}`)?.scrollIntoView({ block: "nearest" });
  }, [sel, results]);
  const close = () => setState({ paletteOpen: false });
  const run = (i: Item | undefined) => { if (i) { i.go(); close(); } };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <motion.div className="dialog palette" role="dialog" aria-modal="true" aria-label={t("palette.placeholder")} onKeyDown={(e) => e.key === "Escape" && close()} initial={{ y: -12, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -8, opacity: 0 }}>
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              aria-activedescendant={`pal-${sel}`}
              placeholder={t("palette.placeholder")}
              value={q}
              onChange={(e) => { setQ(e.target.value); setSel(0); }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.max(0, Math.min(x + 1, results.length - 1))); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(x - 1, 0)); }
                else if (e.key === "Enter") run(results[sel]);
              }}
            />
            <div className="palette-list" id="palette-list" role="listbox">
              {!results.length && <div className="empty">{t("palette.empty")}</div>}
              {results.map((r, i) => (
                <div key={`${r.group}-${r.label}-${i}`}>
                  {(i === 0 || results[i - 1].group !== r.group) && <div className="palette-group">{t(`palette.group.${r.group}`)}</div>}
                  <button id={`pal-${i}`} role="option" aria-selected={i === sel} className="palette-item" onMouseEnter={() => setSel(i)} onClick={() => run(r)}>
                    {r.icon ? <r.icon size={16} /> : r.group === "themes" ? <Palette size={16} /> : r.group === "tweaks" ? <Gauge size={16} /> : <LayoutGrid size={16} />}
                    <span className="grow">{r.label}</span>
                    {r.hint && <span className="faint" style={{ fontSize: "0.8rem" }}>{r.hint}</span>}
                  </button>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Toasts() {
  const { t } = useTranslation();
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>
        {toasts.map((x) => (
          <motion.div key={x.id} className={`toast ${x.kind}`} layout initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }} role={x.kind === "error" ? "alert" : "status"}>
            {(() => { const Icon = TOAST_ICONS[x.kind]; return <Icon size={18} className="toast-icon" aria-hidden />; })()}
            <span className="grow">{x.text}</span>
            {x.action && (
              <button className="btn small" onClick={() => { x.action!.run(); setState((s) => ({ toasts: s.toasts.filter((y) => y.id !== x.id) })); }}>{x.action.label}</button>
            )}
            <button className="toast-close" aria-label={t("common.close")} onClick={() => setState((s) => ({ toasts: s.toasts.filter((y) => y.id !== x.id) }))}><X size={14} /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
