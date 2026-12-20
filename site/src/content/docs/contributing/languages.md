---
title: "Add a language"
description: "Translate one JSON file and the language appears in the picker."
---

1. Create `src/locales/<code>/`, for example `src/locales/it/`, using a standard language code.
2. Copy `ui.json` (and optionally `tweaks.json`) from `src/locales/en/` and translate the values. Keep the keys and the `{{placeholders}}`. Set `language.name` to the language's own name.
3. Rebuild. The language appears in the picker automatically.

Missing keys fall back to English, so a partial translation works. Right-to-left languages (Arabic, Hebrew, Persian, Urdu) switch the layout direction automatically from the language code. `src/locales/de/`, `es/` and `fr/` are complete interface translations you can use as examples; `src/locales/locales.test.ts` checks that every key and placeholder is present.
