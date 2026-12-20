import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { motion } from "motion/react";
import { Check, Copy, Download, Pencil, Trash2, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { Dialog, Switch } from "../components/ui";
import { api, inTauri } from "../lib/api";
import { decode, encode, GALLERY_INDEX, parsePreset, parseTheme } from "../lib/share";
import { DEFAULT_SETTINGS, saveSettings, setState, toast, useApp } from "../lib/store";
import { contrastIssues } from "../theme/contrast";
import { BUILTIN_THEMES } from "../theme/registry";
import { COLOR_TOKENS, SHELL_STYLES, type Theme } from "../theme/types";
import { PresetPreview } from "./Settings";

/** A miniature of the app drawn with the theme's own tokens. */
function Swatch({ theme }: { theme: Theme }) {
  const c = theme.colors;
  const r = Math.min(theme.radius.md, 10);
  const bar = (w: string, color: string, h = 5) => <div style={{ height: h, width: w, background: color, borderRadius: 3 }} />;
  return (
    <div className="theme-swatch" data-sidebar={theme.layout.sidebar} data-shell={theme.layout.shell ?? "classic"} style={{ background: c.bg, borderColor: c.border, fontFamily: "inherit" }}>
      <div className="sw-side" style={{ background: c.layer, borderInlineEnd: `1px solid ${c.border}` }}>
        {bar("70%", c.text, 4)}
        <div style={{ height: 9, borderRadius: r / 2, background: c.accentSoft, marginTop: 6 }} />
        {bar("80%", c.textFaint, 3)}
        {bar("60%", c.textFaint, 3)}
        {bar("75%", c.textFaint, 3)}
      </div>
      <div className="sw-main">
        {bar("45%", c.text, 6)}
        {theme.layout.shell === "tiles" || theme.layout.shell === "dock" ? (
          <div className="sw-tiles">
            {[c.accent, c.info, c.success, c.warning, c.danger, c.accent].map((x, i) => (
              <div key={i} style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: r }}><span style={{ background: x }} /></div>
            ))}
          </div>
        ) : (
        <div className="sw-panel" style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: r }}>
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
            <circle cx="13" cy="13" r="10" fill="none" stroke={c.border} strokeWidth="3" />
            <circle cx="13" cy="13" r="10" fill="none" stroke={c.accent} strokeWidth="3" strokeDasharray="40 63" strokeLinecap="round" transform="rotate(-90 13 13)" />
          </svg>
          <div style={{ flex: 1, display: "grid", gap: 4 }}>
            {bar("80%", c.textMuted, 4)}
            {bar("55%", c.textFaint, 3)}
          </div>
          <div style={{ width: 18, height: 10, borderRadius: 99, background: c.accent, display: "flex", justifyContent: "flex-end", padding: 1.5 }}>
            <div style={{ width: 7, height: 7, borderRadius: 99, background: c.accentText }} />
          </div>
        </div>
        )}
        <div style={{ display: "flex", gap: 4 }}>
          {[c.success, c.warning, c.danger, c.info].map((x) => <div key={x} style={{ width: 7, height: 7, borderRadius: 99, background: x }} />)}
        </div>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span className="row spread"><span className="field-label">{label}</span><span className="muted" style={{ fontVariantNumeric: "tabular-nums" }}>{value}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ accentColor: "var(--c-accent)" }} />
    </label>
  );
}

function Select<T extends string>({ label, value, options, onChange, optionLabel = (o) => o }: { label: string; value: T; options: readonly T[]; onChange: (v: T) => void; optionLabel?: (o: T) => string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((o) => <option key={o} value={o}>{optionLabel(o)}</option>)}</select>
    </label>
  );
}

function Editor({ draft, onClose }: { draft: Theme; onClose: () => void }) {
  const { t } = useTranslation();
  const custom = useApp((s) => s.settings.customThemes);
  const [d, setD] = useState(draft);
  useEffect(() => setState({ previewTheme: d }), [d]);
  useEffect(() => () => setState({ previewTheme: null }), []);
  const issues = contrastIssues(d);
  const up = (patch: Partial<Theme>) => setD((x) => ({ ...x, ...patch }));
  const save = () => {
    const list = custom.some((x) => x.id === d.id) ? custom.map((x) => (x.id === d.id ? d : x)) : [...custom, d];
    void saveSettings({ customThemes: list, themeId: d.id, sidebar: "theme" });
    toast(t("toast.saved"), "success");
    onClose();
  };
  const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "calc(var(--s) * 3)" } as const;
  return (
    <motion.section className="panel" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 5)" }}>
      <div className="row spread">
        <h2>{t("themes.editor")}</h2>
        <div className="row">
          <button className="btn ghost" onClick={onClose}>{t("themes.cancel")}</button>
          <button className="btn primary" onClick={save}>{t("themes.save")}</button>
        </div>
      </div>
      <p className="faint" style={{ fontSize: "0.85rem" }}>{t("themes.previewNote")}</p>
      <div style={grid}>
        <label className="field"><span className="field-label">{t("themes.name")}</span><input className="input" value={d.name} maxLength={60} onChange={(e) => up({ name: e.target.value })} /></label>
        <Select label={t("themes.mode")} value={d.mode} options={["dark", "light"] as const} optionLabel={(o) => t(`themes.opt.mode.${o}`)} onChange={(v) => up({ mode: v })} />
      </div>
      <div>
        <h3 style={{ marginBottom: 8 }}>{t("themes.colors")}</h3>
        <div style={grid}>
          {COLOR_TOKENS.map((k) => (
            <label key={k} className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
              <input type="color" value={d.colors[k]} onChange={(e) => up({ colors: { ...d.colors, [k]: e.target.value } })} style={{ width: 36, height: 28, border: 0, background: "none", padding: 0 }} />
              <span style={{ fontSize: "0.88rem" }}>{t(`token.${k}`)}</span>
            </label>
          ))}
        </div>
        <div style={{ marginTop: 10 }} aria-live="polite">
          {issues.length === 0 ? <span style={{ color: "var(--c-success)", fontSize: "0.88rem" }}><Check size={14} /> {t("themes.contrastOk")}</span> :
            issues.map((i) => <div key={i.pair} style={{ color: "var(--c-danger)", fontSize: "0.85rem" }}>{t("themes.contrastIssue", { ...i })}</div>)}
        </div>
      </div>
      <div>
        <h3 style={{ marginBottom: 8 }}>{t("themes.shape")}</h3>
        <div style={grid}>
          {(["sm", "md", "lg", "xl"] as const).map((k) => (
            <Slider key={k} label={`${t("token.radius")} ${k}`} value={d.radius[k]} min={0} max={48} step={1} onChange={(v) => up({ radius: { ...d.radius, [k]: v } })} />
          ))}
          <Slider label={t("token.blur")} value={d.blur} min={0} max={60} step={1} onChange={(v) => up({ blur: v })} />
          <Slider label={t("token.transparency")} value={d.transparency} min={0.3} max={1} step={0.01} onChange={(v) => up({ transparency: v })} />
          <Select label={t("token.shadow")} value={d.shadow} options={["none", "soft", "deep", "glow", "paper"] as const} optionLabel={(o) => t(`themes.opt.shadow.${o}`)} onChange={(v) => up({ shadow: v })} />
          <Select label={t("token.backdrop")} value={d.backdrop} options={["none", "mica", "acrylic"] as const} optionLabel={(o) => t(`themes.opt.backdrop.${o}`)} onChange={(v) => up({ backdrop: v })} />
          <Slider label={t("token.iconStroke")} value={d.iconStroke} min={1} max={3} step={0.25} onChange={(v) => up({ iconStroke: v })} />
        </div>
      </div>
      <div>
        <h3 style={{ marginBottom: 8 }}>{t("themes.type")} / {t("themes.layout")}</h3>
        <div style={grid}>
          <Select label={t("token.font")} value={d.font.family} options={["manrope", "nunito", "roboto", "serif", "mono", "system"] as const} optionLabel={(o) => t(`themes.opt.font.${o}`)} onChange={(v) => up({ font: { ...d.font, family: v } })} />
          <Slider label={t("token.fontScale")} value={d.font.scale} min={0.8} max={1.3} step={0.05} onChange={(v) => up({ font: { ...d.font, scale: v } })} />
          <Select label={t("token.density")} value={d.density} options={["compact", "comfortable"] as const} optionLabel={(o) => t(`settings.density.${o}`)} onChange={(v) => up({ density: v })} />
          <Select label={t("token.sidebar")} value={d.layout.sidebar} options={["left", "right", "top"] as const} optionLabel={(o) => t(`settings.sidebar.${o}`)} onChange={(v) => up({ layout: { ...d.layout, sidebar: v } })} />
          <Select label={t("token.shell")} value={d.layout.shell ?? "classic"} options={SHELL_STYLES} optionLabel={(o) => t(`themes.layout.${o}`)} onChange={(v) => up({ layout: { ...d.layout, shell: v } })} />
          <Slider label={t("token.sidebarWidth")} value={d.layout.sidebarWidth} min={180} max={360} step={4} onChange={(v) => up({ layout: { ...d.layout, sidebarWidth: v } })} />
        </div>
      </div>
      <div>
        <h3 style={{ marginBottom: 8 }}>{t("themes.motion")}</h3>
        <div style={grid}>
          <Slider label={t("token.stiffness")} value={d.motion.stiffness} min={20} max={1200} step={10} onChange={(v) => up({ motion: { ...d.motion, stiffness: v } })} />
          <Slider label={t("token.damping")} value={d.motion.damping} min={1} max={120} step={1} onChange={(v) => up({ motion: { ...d.motion, damping: v } })} />
          <Slider label={t("token.mass")} value={d.motion.mass} min={0.1} max={5} step={0.1} onChange={(v) => up({ motion: { ...d.motion, mass: v } })} />
          <Slider label={t("token.durationScale")} value={d.motion.durationScale} min={0} max={3} step={0.05} onChange={(v) => up({ motion: { ...d.motion, durationScale: v } })} />
          <Slider label={t("token.stagger")} value={d.motion.stagger} min={0} max={0.3} step={0.005} onChange={(v) => up({ motion: { ...d.motion, stagger: v } })} />
          <Select label={t("token.transition")} value={d.motion.transition} options={["fade", "slide", "scale", "morph"] as const} optionLabel={(o) => t(`themes.opt.transition.${o}`)} onChange={(v) => up({ motion: { ...d.motion, transition: v } })} />
          <Select label={t("token.reducedMotion")} value={d.motion.reducedMotion} options={["system", "always", "never"] as const} optionLabel={(o) => t(`themes.opt.reducedMotion.${o}`)} onChange={(v) => up({ motion: { ...d.motion, reducedMotion: v } })} />
          <label className="row spread"><span className="field-label">{t("token.parallax")}</span><Switch label={t("token.parallax")} checked={d.motion.parallax} onChange={() => up({ motion: { ...d.motion, parallax: !d.motion.parallax } })} /></label>
        </div>
      </div>
    </motion.section>
  );
}

const FEATURED = ["lathe", "fluid", "fluid-night", "lathe-light"];
/** Layout label key: tiles first, then top navigation, then the shell style. */
const layoutKey = (th: Theme) => {
  const shell = th.layout.shell ?? "classic";
  if (shell === "tiles" || shell === "dock" || shell === "flat") return shell;
  return th.layout.sidebar === "top" ? "top" : shell;
};
const changesLayout = (th: Theme) => layoutKey(th) !== "classic" || th.layout.sidebar === "right";

interface GalleryItem { kind: "theme" | "preset"; name: string; author?: string; url: string }

export function Themes({ focus }: { focus?: string }) {
  const { t } = useTranslation();
  const settings = useApp((s) => s.settings);
  const [editing, setEditing] = useState<Theme | null>(null);
  const [importing, setImporting] = useState<Theme | null>(null);
  const [deleting, setDeleting] = useState<Theme | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [gallery, setGallery] = useState<GalleryItem[] | null>(null);
  const [presetPreview, setPresetPreview] = useState<ReturnType<typeof parsePreset> | null>(null);
  const tweaks = useApp((s) => s.tweaks);
  const active = settings.themeId;
  useEffect(() => {
    if (focus) document.getElementById(`theme-${focus}`)?.scrollIntoView({ block: "center" });
  }, [focus]);

  // Picking a theme applies its layout, so a manual navigation position is reset.
  const use = (th: Theme) => void saveSettings({ themeId: th.id, followSystem: false, sidebar: "theme" });
  const duplicate = (th: Theme) => setEditing({ ...structuredClone(th), id: `custom-${Date.now().toString(36)}`, name: `${th.name} copy` });
  const remove = (th: Theme) =>
    void saveSettings({
      customThemes: settings.customThemes.filter((x) => x.id !== th.id),
      themeId: active === th.id ? DEFAULT_SETTINGS.themeId : active,
      // Follow-system picks must not point at a deleted theme.
      darkThemeId: settings.darkThemeId === th.id ? DEFAULT_SETTINGS.darkThemeId : settings.darkThemeId,
      lightThemeId: settings.lightThemeId === th.id ? DEFAULT_SETTINGS.lightThemeId : settings.lightThemeId,
    });
  const exportFile = async (th: Theme) => {
    const json = JSON.stringify(th, null, 2);
    if (!inTauri) return void navigator.clipboard.writeText(json);
    const path = await saveDialog({ defaultPath: `${th.name.replace(/[^\w-]+/g, "-").toLowerCase()}.theme.json`, filters: [{ name: "Lathe theme", extensions: ["json"] }] });
    if (!path) return;
    try {
      await api.writeTextFile(path, json);
      toast(t("toast.saved"), "success");
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const tryImport = (value: unknown) => {
    try {
      setImporting(parseTheme(value));
    } catch (e) {
      toast(t("themes.invalid", { error: String(e) }), "error");
    }
  };
  const importFile = async () => {
    const path = await openDialog({ filters: [{ name: "Lathe theme", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    let value: unknown;
    try {
      value = JSON.parse(await api.readTextFile(path));
    } catch (e) {
      return toast(t("themes.invalid", { error: String(e) }), "error");
    }
    tryImport(value);
  };
  const importCode = async () => {
    try {
      const d = await decode(code ?? "");
      setCode(null);
      if (d.kind === "theme") tryImport(d.value);
      else setPresetPreview(parsePreset(d.value, tweaks));
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const loadGallery = async () => {
    try {
      const idx = JSON.parse(await api.galleryFetch(GALLERY_INDEX)) as { items?: GalleryItem[] };
      setGallery((idx.items ?? []).filter((i) => (i.kind === "theme" || i.kind === "preset") && typeof i.url === "string").slice(0, 200));
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const openGalleryItem = async (i: GalleryItem) => {
    try {
      const v = JSON.parse(await api.galleryFetch(i.url));
      if (i.kind === "theme") tryImport(v);
      else setPresetPreview(parsePreset(v, tweaks));
    } catch (e) {
      toast(String(e), "error");
    }
  };

  const card = (th: Theme, isCustom: boolean) => (
    <div key={th.id} id={`theme-${th.id}`} className="theme-card" data-active={active === th.id}>
      <button className="theme-pick" aria-pressed={active === th.id} onClick={() => use(th)}>
        <Swatch theme={th} />
        <span className="row spread" style={{ flexWrap: "nowrap" }}>
          <span className="grow">
            <span style={{ display: "block", fontWeight: 650 }}>{th.name}</span>
            <span className="faint" style={{ display: "block", fontSize: "0.78rem" }}>{th.mode} · {t(`themes.layout.${layoutKey(th)}`)}</span>
          </span>
          {active === th.id && <Check size={16} color="var(--c-accent)" aria-label={t("themes.active")} />}
        </span>
      </button>
      <div className="row" style={{ gap: 4 }}>
        {isCustom ? (
          <>
            <button className="btn ghost small" onClick={() => setEditing(structuredClone(th))} aria-label={t("themes.edit")} title={t("themes.edit")}><Pencil size={14} /></button>
            <button className="btn ghost small" onClick={() => setDeleting(th)} aria-label={t("themes.delete")} title={t("themes.delete")}><Trash2 size={14} /></button>
          </>
        ) : (
          <button className="btn ghost small" onClick={() => duplicate(th)}>{t("themes.duplicate")}</button>
        )}
        <button className="btn ghost small" onClick={() => void exportFile(th)} aria-label={t("themes.export")} title={t("themes.export")}><Download size={14} /></button>
        <button className="btn ghost small" onClick={async () => { await navigator.clipboard.writeText(await encode("theme", th)); toast(t("toast.copied"), "success"); }} aria-label={t("themes.copyCode")} title={t("themes.copyCode")}><Copy size={14} /></button>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader title={t("themes.title")} lead={t("themes.lead")}>
        <div className="row">
          <button className="btn" onClick={() => void importFile()} disabled={!inTauri}><Upload size={16} /> {t("themes.import")}</button>
          <button className="btn" onClick={() => setCode("")}>{t("themes.importCode")}</button>
        </div>
      </PageHeader>
      {editing && <Editor key={editing.id} draft={editing} onClose={() => setEditing(null)} />}
      {settings.customThemes.length > 0 && (
        <section>
          <h2 style={{ marginBottom: 12 }}>{t("themes.custom")}</h2>
          <div className="grid">{settings.customThemes.map((th) => card(th, true))}</div>
        </section>
      )}
      <section>
        <h2 style={{ marginBottom: 12 }}>{t("themes.featured")}</h2>
        <div className="grid">{FEATURED.map((id) => BUILTIN_THEMES.find((x) => x.id === id)).filter((x): x is Theme => !!x).map((th) => card(th, false))}</div>
      </section>
      <section>
        <h2 style={{ marginBottom: 4 }}>{t("themes.layouts")}</h2>
        <p className="muted" style={{ marginBottom: 12 }}>{t("themes.layoutsLead")}</p>
        <div className="grid">{BUILTIN_THEMES.filter((x) => !FEATURED.includes(x.id) && changesLayout(x)).map((th) => card(th, false))}</div>
      </section>
      <section>
        <h2 style={{ marginBottom: 12 }}>{t("themes.builtin")}</h2>
        <div className="grid">{BUILTIN_THEMES.filter((x) => !FEATURED.includes(x.id) && !changesLayout(x)).map((th) => card(th, false))}</div>
      </section>
      <section className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2>{t("gallery.title")}</h2>
        {!settings.galleryEnabled ? <p className="muted">{t("gallery.off")}</p> : !gallery ? (
          <div><button className="btn" onClick={() => void loadGallery()}>{t("gallery.load")}</button></div>
        ) : (
          <table className="table"><tbody>{gallery.map((i) => (
            <tr key={i.url}><td>{i.name}</td><td className="muted">{i.kind}</td><td className="muted">{i.author}</td><td className="num"><button className="btn small" onClick={() => void openGalleryItem(i)}>{t("gallery.install")}</button></td></tr>
          ))}</tbody></table>
        )}
      </section>
      <Dialog open={code !== null} onClose={() => setCode(null)} title={t("themes.importCode")} footer={<><button className="btn ghost" onClick={() => setCode(null)}>{t("common.cancel")}</button><button className="btn primary" disabled={!code?.trim()} onClick={() => void importCode()}>{t("themes.import")}</button></>}>
        <textarea className="input" rows={5} value={code ?? ""} onChange={(e) => setCode(e.target.value)} spellCheck={false} />
      </Dialog>
      <Dialog
        open={!!importing}
        onClose={() => setImporting(null)}
        title={t("themes.importPreview")}
        footer={<><button className="btn ghost" onClick={() => setImporting(null)}>{t("common.cancel")}</button><button className="btn primary" onClick={() => { void saveSettings({ customThemes: [...settings.customThemes, importing!] }); setImporting(null); toast(t("toast.imported"), "success"); }}>{t("themes.import")}</button></>}
      >
        {importing && (
          <>
            <Swatch theme={importing} />
            <strong>{importing.name}</strong>
            {contrastIssues(importing).map((i) => <div key={i.pair} style={{ color: "var(--c-danger)", fontSize: "0.85rem" }}>{t("themes.contrastIssue", { ...i })}</div>)}
          </>
        )}
      </Dialog>
      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("themes.deleteTitle", { name: deleting?.name ?? "" })}
        footer={<><button className="btn ghost" onClick={() => setDeleting(null)}>{t("common.cancel")}</button><button className="btn danger" onClick={() => { remove(deleting!); setDeleting(null); }}>{t("themes.delete")}</button></>}
      >
        <p>{t("themes.deleteBody")}</p>
      </Dialog>
      <PresetPreview preview={presetPreview} onClose={() => setPresetPreview(null)} />
    </>
  );
}
