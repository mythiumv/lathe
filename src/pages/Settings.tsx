import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { Dialog, Segmented, Switch } from "../components/ui";
import { createRestorePoint, queue, runApps, runBatch } from "../lib/actions";
import { guardMessage } from "../lib/guard";
import { liveCount, pickGame, switchPlan } from "../lib/profiles";
import { api, inTauri } from "../lib/api";
import { saveText } from "../lib/files";
import { decode, encode, makePreset, parsePreset } from "../lib/share";
import { getState, navigate, refreshStates, saveSettings, setState, toast, useApp, type Settings } from "../lib/store";
import { BUILTIN_THEMES } from "../theme/registry";

function Row({ label, desc, children }: { label: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="setting">
      <div className="grow">
        <div>{label}</div>
        {desc && <div className="desc">{desc}</div>}
      </div>
      {children}
    </div>
  );
}

export function usePresetImport() {
  const tweaks = useApp((s) => s.tweaks);
  const [preview, setPreview] = useState<ReturnType<typeof parsePreset> | null>(null);
  const open = (value: unknown) => {
    try {
      setPreview(parsePreset(value, tweaks));
    } catch (e) {
      toast(String(e), "error");
    }
  };
  return { preview, open, close: () => setPreview(null) };
}

export function PresetPreview({ preview, onClose }: { preview: ReturnType<typeof parsePreset> | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={!!preview}
      onClose={onClose}
      title={t("preset.previewTitle")}
      footer={<><button className="btn ghost" onClick={onClose}>{t("common.cancel")}</button><button className="btn primary" onClick={() => { queue(preview!.ids); onClose(); toast(t("toast.imported"), "success"); }}>{t("preset.queue")}</button></>}
    >
      {preview && (
        <>
          <strong>{preview.name}</strong>
          <p>{t("preset.previewBody", { count: preview.ids.length })}</p>
          {preview.stripped > 0 && <div className="warn-box">{t("preset.stripped", { count: preview.stripped })}</div>}
          {preview.unknown > 0 && <p className="muted">{t("preset.unknown", { count: preview.unknown })}</p>}
          <ul style={{ maxHeight: 240, overflow: "auto", margin: 0 }}>{preview.ids.map((id) => <li key={id}>{t(`tweak:${id}.name`)}</li>)}</ul>
        </>
      )}
    </Dialog>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const s = useApp((x) => x.settings);
  const info = useApp((x) => x.info)!;
  const set = (p: Partial<Settings>) => void saveSettings(p);
  const preset = usePresetImport();
  const [code, setCode] = useState<string | null>(null);
  const [update, setUpdate] = useState<string | null>(null);

  const busy = useApp((x) => !!x.busy);
  const states = useApp((x) => x.states);
  const [profileName, setProfileName] = useState<string | null>(null);
  // The profile being edited; null while saving a new one.
  const [editing, setEditing] = useState<string | null>(null);
  const [replaceTweaks, setReplaceTweaks] = useState(false);
  const [games, setGames] = useState<string[]>([]);
  const tweaks = useApp((x) => x.tweaks);
  const [checking, setChecking] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  // null = winget unavailable (or not read yet): app options stay hidden.
  const [installed, setInstalled] = useState<string[] | null>(null);
  const [withApps, setWithApps] = useState(true);
  useEffect(() => { api.appsInstalled().then(setInstalled).catch(() => setInstalled(null)); }, []);
  const switchTarget = s.profiles.find((p) => p.id === switching);
  const plan = switchTarget ? switchPlan(switchTarget.ids, s.profiles.find((p) => p.id === s.activeProfile && p.id !== switchTarget.id)?.ids ?? null, states, installed ?? [], installed ? switchTarget.apps : []) : null;
  const appliedIds = () => Object.entries(getState().states).filter(([, v]) => v === "applied").map(([k]) => k)
    .filter((id) => getState().tweaks.find((x) => x.id === id)?.risk !== "dangerous");
  /** Save the profiles, and match the tray and sign-in start when the linked games changed. */
  const saveProfiles = async (profiles: Settings["profiles"], more: Partial<Settings> = {}) => {
    const linked = (list: Settings["profiles"]) => list.flatMap((p) => p.games ?? []).join("|");
    const changed = linked(profiles) !== linked(s.profiles);
    try {
      await saveSettings({ profiles, ...more });
      if (changed) await api.gamesSync();
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const addGame = async () => {
    const path = await openDialog({ filters: [{ name: t("profiles.gameFilter"), extensions: ["exe"] }] });
    if (typeof path !== "string") return;
    const { game, taken } = pickGame(path, s.profiles, editing);
    if (taken) return toast(t("profiles.gameTaken", { game, name: taken.name }), "error");
    setGames((g) => (g.some((x) => x.toLowerCase() === game.toLowerCase()) ? g : [...g, game]));
  };
  const profileIds = (!replaceTweaks && s.profiles.find((p) => p.id === editing)?.ids) || appliedIds();
  const exportPreset = async () => {
    const json = JSON.stringify(makePreset("My Lathe preset", appliedIds()), null, 2);
    try {
      if (await saveText("my.preset.json", "json", json)) toast(t("toast.saved"), "success");
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const importPreset = async () => {
    const path = await openDialog({ filters: [{ name: "Lathe preset", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    let value: unknown;
    try {
      value = JSON.parse(await api.readTextFile(path));
    } catch (e) {
      return toast(String(e), "error");
    }
    preset.open(value);
  };
  const pasteCode = async () => {
    try {
      const d = await decode(code ?? "");
      if (d.kind !== "preset") throw new Error("This is a theme code. Paste it on the Themes page.");
      setCode(null);
      preset.open(d.value);
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const checkUpdate = async () => {
    try {
      const u = await api.updateCheck();
      setState({ update: u }); // Opens the install dialog
      setUpdate(u ? t("settings.updateAvailable", { version: u.version }) : t("settings.upToDate"));
    } catch (e) {
      setUpdate(String(e));
    }
  };
  const setSchedule = async (enabled: boolean, frequency = s.maintenance.frequency, time = s.maintenance.time) => {
    try {
      await api.scheduleSet(enabled, frequency, time);
      set({ maintenance: { enabled, frequency, time } });
    } catch (e) {
      toast(String(e), "error");
    }
  };

  const setGuard = async (enabled: boolean, mode = s.guard.mode) => {
    try {
      await api.guardSet(enabled, mode);
      set({ guard: { enabled, mode } });
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const checkGuard = async () => {
    setChecking(true);
    try {
      const m = guardMessage(await api.guardCheck(), s.guard.mode);
      toast(t(m.key, { count: m.count }), m.key === "guard.result.ask" ? "info" : "success");
      await refreshStates();
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <PageHeader title={t("settings.title")} />
      <section className="panel">
        <h2>{t("settings.apply")}</h2>
        <Row label={t("settings.applyMode")} desc={t(`settings.applyMode.${s.applyMode}`)}>
          <Segmented label={t("settings.applyMode")} value={s.applyMode} onChange={(v) => set({ applyMode: v })} options={[{ value: "instant", label: t("settings.applyMode.instantShort") }, { value: "queue", label: t("settings.applyMode.queueShort") }]} />
        </Row>
        <Row label={t("settings.dryRun")} desc={t("settings.dryRunDesc")}><Switch label={t("settings.dryRun")} checked={s.dryRun} onChange={() => set({ dryRun: !s.dryRun })} /></Row>
        <Row label={t("settings.restoreBeforeBatch")}><Switch label={t("settings.restoreBeforeBatch")} checked={s.restoreBeforeBatch} onChange={() => set({ restoreBeforeBatch: !s.restoreBeforeBatch })} /></Row>
        <Row label={t("settings.restorePoint")}><button className="btn" onClick={() => void createRestorePoint()}>{t("settings.restorePoint")}</button></Row>
      </section>

      <section className="panel">
        <h2>{t("settings.appearance")}</h2>
        <Row label={t("nav.themes")}><button className="btn" onClick={() => navigate({ name: "themes" })}>{t("nav.themes")}</button></Row>
        <Row label={t("settings.followSystem")}><Switch label={t("settings.followSystem")} checked={s.followSystem} onChange={() => set({ followSystem: !s.followSystem })} /></Row>
        {s.followSystem && (
          <>
            <Row label={t("settings.darkTheme")}>
              <select className="input" aria-label={t("settings.darkTheme")} value={s.darkThemeId} onChange={(e) => set({ darkThemeId: e.target.value })}>{[...BUILTIN_THEMES, ...s.customThemes].filter((x) => x.mode === "dark").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </Row>
            <Row label={t("settings.lightTheme")}>
              <select className="input" aria-label={t("settings.lightTheme")} value={s.lightThemeId} onChange={(e) => set({ lightThemeId: e.target.value })}>{[...BUILTIN_THEMES, ...s.customThemes].filter((x) => x.mode === "light").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </Row>
          </>
        )}
        <Row label={t("settings.animations")}>
          <Segmented label={t("settings.animations")} value={s.animations} onChange={(v) => set({ animations: v })} options={(["on", "system", "off"] as const).map((v) => ({ value: v, label: t(`settings.animations.${v}`) }))} />
        </Row>
        <Row label={t("settings.sidebar")}>
          <select className="input" aria-label={t("settings.sidebar")} value={s.sidebar} onChange={(e) => set({ sidebar: e.target.value as Settings["sidebar"] })}>{(["theme", "left", "right", "top"] as const).map((v) => <option key={v} value={v}>{t(`settings.sidebar.${v}`)}</option>)}</select>
        </Row>
        <Row label={t("settings.density")}>
          <select className="input" aria-label={t("settings.density")} value={s.density} onChange={(e) => set({ density: e.target.value as Settings["density"] })}>{(["theme", "compact", "comfortable"] as const).map((v) => <option key={v} value={v}>{t(`settings.density.${v}`)}</option>)}</select>
        </Row>
        <Row label={t("settings.homeModules")}>
          <div className="row" style={{ gap: 6 }}>
            {["overview", "dial", "wizard", "recent"].map((m) => (
              <button key={m} className="chip" aria-pressed={s.homeModules.includes(m)} onClick={() => set({ homeModules: s.homeModules.includes(m) ? s.homeModules.filter((x) => x !== m) : [...s.homeModules, m] })}>{t(`settings.module.${m}`)}</button>
            ))}
          </div>
        </Row>
      </section>

      <section className="panel">
        <div className="row spread">
          <div>
            <h2>{t("profiles.title")}</h2>
            <p className="muted" style={{ fontSize: "0.86rem", marginTop: 4 }}>{t("profiles.lead")}</p>
          </div>
          <button className="btn" onClick={() => { setEditing(null); setGames([]); setWithApps(true); setProfileName(""); }}>{t("profiles.save")}</button>
        </div>
        {s.profiles.length === 0 && <p className="faint" style={{ paddingTop: "calc(var(--s) * 3)" }}>{t("profiles.empty")}</p>}
        {s.profiles.map((p) => {
          const active = s.activeProfile === p.id;
          return (
            <Row key={p.id} label={p.name} desc={t("profiles.count", { count: p.ids.length }) + (p.apps?.length ? " · " + t("profiles.appCount", { count: p.apps.length }) : "") + (p.games?.length ? " · " + p.games.join(", ") : "")}>
              <div className="row" style={{ gap: 6 }}>
                {s.gameSession?.profile === p.id && <span className="chip" style={{ color: "var(--c-accent)" }}>{t("profiles.running", { game: s.gameSession.game })}</span>}
                {active && <span className="chip" style={{ color: "var(--c-accent)" }}>{t("profiles.active")}</span>}
                <button className="btn small" disabled={busy} onClick={() => setSwitching(p.id)}>{t(active ? "profiles.reapply" : "profiles.switch")}</button>
                <button className="btn ghost small" onClick={() => { setEditing(p.id); setGames(p.games ?? []); setReplaceTweaks(false); setWithApps(!!p.apps?.length); setProfileName(p.name); }}>{t("profiles.edit")}</button>
                <button className="btn ghost small" onClick={() => void saveProfiles(s.profiles.filter((x) => x.id !== p.id), { activeProfile: active ? null : s.activeProfile })}>{t("themes.delete")}</button>
              </div>
            </Row>
          );
        })}
      </section>

      <section className="panel">
        <h2>{t("settings.presets")}</h2>
        <div className="row" style={{ paddingTop: "calc(var(--s) * 3)" }}>
          <button className="btn" onClick={() => void exportPreset()}>{t("settings.exportPreset")}</button>
          <button className="btn" onClick={() => void importPreset()} disabled={!inTauri}>{t("settings.importPreset")}</button>
          <button className="btn" onClick={async () => { await navigator.clipboard.writeText(await encode("preset", makePreset("Shared preset", appliedIds()))); toast(t("toast.copied"), "success"); }}>{t("settings.copyPreset")}</button>
          <button className="btn" onClick={() => setCode("")}>{t("settings.pastePreset")}</button>
        </div>
      </section>

      <section className="panel">
        <h2>{t("guard.title")}</h2>
        <p className="muted" style={{ fontSize: "0.88rem", marginTop: 6 }}>{t("guard.lead")}</p>
        <Row label={t("guard.enabled")}><Switch label={t("guard.enabled")} checked={s.guard.enabled} onChange={() => void setGuard(!s.guard.enabled)} /></Row>
        <Row label={t("guard.mode")}>
          <Segmented label={t("guard.mode")} value={s.guard.mode} onChange={(v) => s.guard.enabled ? void setGuard(true, v) : set({ guard: { ...s.guard, mode: v } })} options={[{ value: "auto", label: t("guard.mode.auto") }, { value: "ask", label: t("guard.mode.ask") }]} />
        </Row>
        <Row label={t("guard.check")}><button className="btn" disabled={checking || busy} onClick={() => void checkGuard()}>{t(checking ? "guard.checking" : "guard.check")}</button></Row>
      </section>

      <section className="panel">
        <h2>{t("settings.maintenance")}</h2>
        <p className="muted" style={{ fontSize: "0.88rem", marginTop: 6 }}>{t("settings.maintenanceDesc")}</p>
        <Row label={t("settings.maintenanceEnabled")}><Switch label={t("settings.maintenanceEnabled")} checked={s.maintenance.enabled} onChange={() => void setSchedule(!s.maintenance.enabled)} /></Row>
        <Row label={t("settings.frequency")}>
          <Segmented label={t("settings.frequency")} value={s.maintenance.frequency} onChange={(v) => s.maintenance.enabled ? void setSchedule(true, v) : set({ maintenance: { ...s.maintenance, frequency: v } })} options={[{ value: "daily", label: t("settings.daily") }, { value: "weekly", label: t("settings.weekly") }]} />
        </Row>
        <Row label={t("settings.time")}>
          <input type="time" className="input" aria-label={t("settings.time")} value={s.maintenance.time} onChange={(e) => !e.target.value ? undefined : s.maintenance.enabled ? void setSchedule(true, undefined, e.target.value) : set({ maintenance: { ...s.maintenance, time: e.target.value } })} />
        </Row>
      </section>

      <section className="panel">
        <h2>{t("settings.privacy")}</h2>
        <p className="muted" style={{ fontSize: "0.88rem", marginTop: 6 }}>{t("settings.privacyLead")}</p>
        <Row label={t("settings.updates")} desc={update ?? undefined}>
          <div className="row">
            <select className="input" aria-label={t("settings.updates")} value={s.updates} onChange={(e) => set({ updates: e.target.value as Settings["updates"] })}>{(["auto", "manual", "off"] as const).map((v) => <option key={v} value={v}>{t(`settings.updates.${v}`)}</option>)}</select>
            <button className="btn" disabled={s.updates === "off" || !inTauri} onClick={() => void checkUpdate()}>{t("settings.checkNow")}</button>
          </div>
        </Row>
        <Row label={t("settings.gallery")} desc={t("settings.galleryDesc")}><Switch label={t("settings.gallery")} checked={s.galleryEnabled} onChange={() => set({ galleryEnabled: !s.galleryEnabled })} /></Row>
        <Row label={t("nav.network")}><button className="btn" onClick={() => navigate({ name: "network" })}>{t("nav.network")}</button></Row>
      </section>

      <section className="panel">
        <h2>{t("settings.about")}</h2>
        <Row label="Lathe"><span className="muted">{info.version}</span></Row>
        <Row label={t("settings.dataDir")}><span className="mono muted">{info.dataDir}</span></Row>
        <Row label={t("settings.portable")}><span className="muted">{info.portable ? t("common.on") : t("common.off")}</span></Row>
      </section>

      <Dialog open={code !== null} onClose={() => setCode(null)} title={t("settings.pastePreset")} footer={<><button className="btn ghost" onClick={() => setCode(null)}>{t("common.cancel")}</button><button className="btn primary" disabled={!code?.trim()} onClick={() => void pasteCode()}>{t("common.confirm")}</button></>}>
        <textarea className="input" rows={5} value={code ?? ""} onChange={(e) => setCode(e.target.value)} spellCheck={false} />
      </Dialog>
      <PresetPreview preview={preset.preview} onClose={preset.close} />
      <Dialog
        open={profileName !== null}
        onClose={() => setProfileName(null)}
        title={t(editing ? "profiles.edit" : "profiles.save")}
        footer={<>
          <button className="btn ghost" onClick={() => setProfileName(null)}>{t("common.cancel")}</button>
          <button className="btn primary" disabled={!profileName?.trim()} onClick={() => {
            const name = profileName!.trim().slice(0, 40);
            const now = { ids: appliedIds(), apps: withApps && installed ? installed : undefined };
            if (editing) {
              void saveProfiles(s.profiles.map((x) => (x.id === editing ? { ...x, name, games, ...(replaceTweaks ? now : {}) } : x)));
              setProfileName(null);
              toast(t("toast.saved"), "success");
              return;
            }
            const p = { id: `p${Date.now()}`, name, ids: appliedIds(), games, ...(withApps && installed?.length ? { apps: installed } : {}) };
            void saveProfiles([...s.profiles, p], { activeProfile: p.id });
            setProfileName(null);
            toast(t("profiles.saved", { name: p.name, count: p.ids.length }), "success");
          }}>{t("profiles.saveBtn")}</button>
        </>}
      >
        {editing ? (
          <label className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={replaceTweaks} onChange={(e) => setReplaceTweaks(e.target.checked)} />
            {t("profiles.replaceTweaks", { count: appliedIds().length })}
          </label>
        ) : <p className="muted">{t("profiles.saveBody", { count: appliedIds().length })}</p>}
        {!!installed?.length && (!editing || replaceTweaks) && (
          <label className="row" style={{ gap: 8, marginTop: 12 }}>
            <input type="checkbox" checked={withApps} onChange={(e) => setWithApps(e.target.checked)} />
            {t("profiles.includeApps", { count: installed.length })}
          </label>
        )}
        <input className="input" style={{ width: "100%", marginTop: 12 }} aria-label={t("profiles.name")} placeholder={t("profiles.namePlaceholder")} value={profileName ?? ""} onChange={(e) => setProfileName(e.target.value)} />
        <h3 style={{ marginTop: 16 }}>{t("profiles.games")}</h3>
        <p className="muted" style={{ fontSize: "0.86rem", marginTop: 4 }}>{t("profiles.gamesLead")}</p>
        <div className="row" style={{ gap: 6, marginTop: 8 }}>
          {games.map((g) => (
            <button key={g} className="chip" aria-label={t("profiles.removeGame", { game: g })} onClick={() => setGames(games.filter((x) => x !== g))}>{g} <X size={12} /></button>
          ))}
          <button className="btn small" disabled={!inTauri} onClick={() => void addGame()}>{t("profiles.addGame")}</button>
        </div>
        {games.length > 0 && <p className="faint" style={{ fontSize: "0.85rem", marginTop: 8 }}>{t("profiles.live", { live: liveCount(profileIds, tweaks), count: profileIds.length })}</p>}
      </Dialog>
      <Dialog
        open={!!switchTarget}
        onClose={() => setSwitching(null)}
        title={t("profiles.switchTitle", { name: switchTarget?.name })}
        footer={<>
          <button className="btn ghost" onClick={() => setSwitching(null)}>{t("common.cancel")}</button>
          <button className="btn primary" disabled={!plan || (switching === s.activeProfile && !plan.apply.length && !plan.revert.length && !plan.installApps.length)} onClick={async () => {
            const target = switchTarget!;
            setSwitching(null);
            if (!plan) return;
            // A dry run or a failed batch switched nothing, so the old profile stays the active one.
            const tweaks = plan.apply.length + plan.revert.length > 0;
            const ran = tweaks && await runBatch(plan.apply, plan.revert, { restorePoint: s.restoreBeforeBatch && plan.apply.length > 0 });
            if (tweaks ? !ran : s.dryRun) return;
            set({ activeProfile: target.id });
            const next = await runApps("install", plan.installApps);
            if (next) setInstalled(next);
          }}>{t("profiles.switch")}</button>
        </>}
      >
        {plan && (plan.apply.length || plan.revert.length || plan.installApps.length ? (
          <>
            {plan.apply.length > 0 && <p>{t("profiles.willApply", { count: plan.apply.length })}</p>}
            {plan.revert.length > 0 && <p>{t("profiles.willRevert", { count: plan.revert.length })}</p>}
            {plan.installApps.length > 0 && <p>{t("profiles.willInstallApps", { count: plan.installApps.length })}</p>}
          </>
        ) : <p>{t("profiles.nothing")}</p>)}
      </Dialog>
    </>
  );
}
