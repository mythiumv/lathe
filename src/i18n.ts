import i18n from "i18next";
import { initReactI18next } from "react-i18next";

// Interface text lives in src/locales/en: ui.json and the generated tweaks.json.
const files = import.meta.glob<Record<string, string>>("./locales/*/*.json", { eager: true, import: "default" });

const resources: Record<string, Record<string, Record<string, string>>> = {};
for (const [path, data] of Object.entries(files)) {
  const [, lang, ns] = path.match(/\.\/locales\/([^/]+)\/([^/]+)\.json$/)!;
  (resources[lang] ??= {})[ns === "tweaks" ? "tweak" : ns] = data;
}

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

export default i18n;
