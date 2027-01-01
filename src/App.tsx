import { Copy, Minus, Square, X } from "lucide-react";
import { AnimatePresence, motion, PresenceContext, useScroll, useTransform } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CommandPalette, PendingTray, Sidebar, Toasts } from "./components/Shell";
import { Dialog } from "./components/ui";
import { bytes } from "./lib/format";
import { createRestorePoint } from "./lib/actions";
import { api, inTauri } from "./lib/api";
import { saveSettings, setState, toast, useApp } from "./lib/store";
import { Activity, Network } from "./pages/Logs";
import { Benchmark } from "./pages/Benchmark";
import { Category } from "./pages/Category";
import { Cleanup } from "./pages/Cleanup";
import { DangerZone } from "./pages/DangerZone";
import { Home } from "./pages/Home";
import { Monitor } from "./pages/Monitor";
import { SettingsPage } from "./pages/Settings";
import { Apps } from "./pages/Apps";
import { GameSettings } from "./pages/GameSettings";
import { Startup } from "./pages/Startup";
import { Themes } from "./pages/Themes";
import { Wizard } from "./pages/Wizard";
import { applyTheme } from "./theme/apply";
import { MotionProvider, pageVariants, useMotion } from "./theme/motion";
import { findTheme } from "./theme/registry";
import type { Theme } from "./theme/types";

function useSystemDark() {
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => setDark(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return dark;
}

/** The theme in effect: preview (editor) > follow-system > selected, plus layout overrides. */
export function useActiveTheme(): Theme {
  const settings = useApp((s) => s.settings);
  const preview = useApp((s) => s.previewTheme);
  const sysDark = useSystemDark();
  return useMemo(() => {
    const id = settings.followSystem ? (sysDark ? settings.darkThemeId : settings.lightThemeId) : settings.themeId;
    const base = preview ?? findTheme(id, settings.customThemes);
    return {
      ...base,
      density: settings.density === "theme" ? base.density : settings.density,
      layout: {
        sidebar: settings.sidebar === "theme" ? base.layout.sidebar : settings.sidebar,
        // The theme editor previews its own width; otherwise a dragged width wins.
        sidebarWidth: preview ? base.layout.sidebarWidth : (settings.sidebarWidth ?? base.layout.sidebarWidth),
        // Custom themes saved before layout styles existed have no shell.
        shell: base.layout.shell ?? "classic",
      },
    };
  }, [settings, preview, sysDark]);
}

/** Page header with optional parallax (theme motion profile). */
export function PageHeader({ title, lead, children, icon }: { title: string; lead?: string; children?: ReactNode; icon?: ReactNode }) {
  const { profile, still } = useMotion();
  const ref = useRef<HTMLDivElement>(null);
  const scroller = typeof document !== "undefined" ? (document.querySelector(".page-scroll") as HTMLElement | null) : null;
  const { scrollY } = useScroll({ container: scroller ? { current: scroller } : undefined });
  const y = useTransform(scrollY, [0, 300], [0, profile.parallax && !still ? 60 : 0]);
  const opacity = useTransform(scrollY, [0, 260], [1, profile.parallax && !still ? 0.35 : 1]);
  return (
    <motion.header ref={ref} className="page-head" style={{ y, opacity }}>
      <div className="row" style={{ gap: "calc(var(--s) * 3)" }}>
        {icon}
        <h1>{title}</h1>
      </div>
      {lead && <p className="lead">{lead}</p>}
      {children}
    </motion.header>
  );
}

function Pages() {
  const page = useApp((s) => s.page);
  const { profile, still, page: transition } = useMotion();
  const scrollRef = useRef<HTMLDivElement>(null);
  const v = pageVariants(profile.transition, still);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [page.name, page.arg]);
  const content = (() => {
    switch (page.name) {
      case "home": return <Home />;
      case "category": return <Category id={page.arg!} focus={page.focus} scrollRef={scrollRef} />;
      case "danger": return <DangerZone focus={page.focus} scrollRef={scrollRef} />;
      case "wizard": return <Wizard />;
      case "cleanup": return <Cleanup />;
      case "startup": return <Startup />;
      case "monitor": return <Monitor />;
      case "benchmark": return <Benchmark />;
      case "themes": return <Themes focus={page.focus} />;
      case "settings": return <SettingsPage />;
      case "activity": return <Activity />;
      case "network": return <Network />;
      case "apps": return <Apps />;
      case "games": return <GameSettings />;
    }
  })();
  return (
    <div className="page-scroll" ref={scrollRef}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.main key={`${page.name}-${page.arg ?? ""}`} className="page" tabIndex={-1} initial={v.initial} animate={v.animate} exit={v.exit} transition={transition}>
          {/* Only the page itself animates out. Motion parts that mount inside a leaving page (for example
              list items arriving from a slow load) would otherwise join its exit and hold it forever. */}
          <PresenceContext.Provider value={null}>{content}</PresenceContext.Provider>
        </motion.main>
      </AnimatePresence>
    </div>
  );
}

function FirstRun() {
  const { t } = useTranslation();
  const ready = useApp((s) => s.ready);
  const done = useApp((s) => s.settings.firstRunDone);
  const error = useApp((s) => s.error);
  const open = ready && !done && !error;
  const skip = () => void saveSettings({ firstRunDone: true });
  return (
    <Dialog
      open={open}
      onClose={skip}
      title={t("first.title")}
      footer={
        <>
          <button className="btn ghost" onClick={skip}>{t("first.skip")}</button>
          <button className="btn primary" onClick={() => void createRestorePoint()}>{t("first.create")}</button>
        </>
      }
    >
      <p>{t("first.body")}</p>
      <p className="muted" style={{ fontSize: "0.88rem" }}>{t("first.note")}</p>
    </Dialog>
  );
}

function UpdatePrompt() {
  const { t } = useTranslation();
  const ready = useApp((s) => s.ready);
  const mode = useApp((s) => s.settings.updates);
  const portable = useApp((s) => s.info?.portable);
  const update = useApp((s) => s.update);
  // Bytes downloaded; null when no install is running.
  const [got, setGot] = useState<number | null>(null);
  const close = () => setState({ update: null });
  const install = async () => {
    setGot(0);
    try {
      await api.updateInstall(setGot);
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setGot(null);
    }
  };
  useEffect(() => {
    // Dev builds never auto-check: there is no release for a dev version.
    if (!ready || mode !== "auto" || !inTauri || import.meta.env.DEV) return;
    api.updateCheck().then((update) => setState({ update })).catch(() => undefined);
  }, [ready, mode]);
  if (!update) return null;
  return (
    <Dialog
      open
      onClose={() => got === null && close()}
      title={t("update.available", { version: update.version })}
      footer={
        <>
          <button className="btn ghost" disabled={got !== null} onClick={close}>{t("update.later")}</button>
          {portable ? (
            <a className="btn primary" href={update.downloadUrl} target="_blank" rel="noreferrer">{t("settings.downloadPage")}</a>
          ) : (
            <button className="btn primary" disabled={got !== null} onClick={() => void install()}>{t("update.install")}</button>
          )}
        </>
      }
    >
      {portable && <p className="muted">{t("settings.portableUpdate")}</p>}
      {update.notes && <p style={{ whiteSpace: "pre-wrap", maxHeight: 240, overflow: "auto" }}>{update.notes}</p>}
      {got !== null && <p className="muted" role="status">{t("update.downloading", { size: bytes(got) })}</p>}
    </Dialog>
  );
}

/** Custom title bar: the whole strip drags the window; controls follow Windows conventions. */
function TitleBar() {
  const { t } = useTranslation();
  const [max, setMax] = useState(false);
  const win = useRef<import("@tauri-apps/api/window").Window | null>(null);
  useEffect(() => {
    if (!inTauri) return;
    let off: (() => void) | undefined;
    void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      const w = (win.current = getCurrentWindow());
      setMax(await w.isMaximized());
      off = await w.onResized(async () => setMax(await w.isMaximized()));
    });
    return () => off?.();
  }, []);
  if (!inTauri) return null;
  return (
    <div className="titlebar" data-tauri-drag-region onDoubleClick={() => void win.current?.toggleMaximize()}>
      <div className="grow" data-tauri-drag-region />
      <div className="win-controls">
        <button aria-label={t("window.minimize")} onClick={() => void win.current?.minimize()}><Minus size={16} /></button>
        <button aria-label={t(max ? "window.restore" : "window.maximize")} onClick={() => void win.current?.toggleMaximize()}>{max ? <Copy size={13} /> : <Square size={13} />}</button>
        <button className="close" aria-label={t("window.close")} onClick={() => void win.current?.close()}><X size={17} /></button>
      </div>
    </div>
  );
}

export default function App() {
  const { t } = useTranslation();
  const theme = useActiveTheme();
  const settings = useApp((s) => s.settings);
  const ready = useApp((s) => s.ready);
  const error = useApp((s) => s.error);

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => {
    if (inTauri) void api.setBackdrop(theme.backdrop, theme.mode === "dark").catch(() => undefined);
  }, [theme.backdrop, theme.mode]);

  return (
    <MotionProvider profile={theme.motion} setting={settings.animations}>
      <div className="shell" data-sidebar={theme.layout.sidebar} data-shell={theme.layout.shell}>
        <button className="skip-link" onClick={() => document.querySelector<HTMLElement>("main.page")?.focus()}>{t("nav.skip")}</button>
        <Sidebar />
        <div className="main">
          <TitleBar />
          {!ready ? (
            <div className="empty" style={{ margin: "auto" }}>{t("common.loading")}</div>
          ) : error ? (
            <div className="empty" style={{ margin: "auto" }} role="alert">{t("common.error", { error })}</div>
          ) : (
            <Pages />
          )}
          <PendingTray />
        </div>
      </div>
      <CommandPalette />
      <Toasts />
      <FirstRun />
      <UpdatePrompt />
    </MotionProvider>
  );
}
