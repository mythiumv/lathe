import i18n from "i18next";
import { initReactI18next } from "react-i18next";

// Each language is a folder in src/locales with ui.json and (optionally) tweaks.json.
// Missing keys fall back to English.
const files = import.meta.glob<Record<string, string>>("./locales/*/*.json", { eager: true, import: "default" });

const resources: Record<string, Record<string, Record<string, string>>> = {};
for (const [path, data] of Object.entries(files)) {
  const [, lang, ns] = path.match(/\.\/locales\/([^/]+)\/([^/]+)\.json$/)!;
  (resources[lang] ??= {})[ns === "tweaks" ? "tweak" : ns] = data;
}

export const LANGUAGES = Object.keys(resources)
  .map((code) => ({ code, name: resources[code].ui?.["language.name"] ?? code }))
  .sort((a, b) => a.name.localeCompare(b.name));

void i18n.use(initReactI18next).init({
  resources,
  lng: "en",
  fallbackLng: "en",
  ns: ["ui", "tweak"],
  defaultNS: "ui",
  keySeparator: false,
  interpolation: { escapeValue: false },
  returnNull: false,
});

export function setLanguage(code: string) {
  void i18n.changeLanguage(resources[code] ? code : "en");
  document.documentElement.lang = i18n.language;
  document.documentElement.dir = i18n.dir(i18n.language);
}

export default i18n;
