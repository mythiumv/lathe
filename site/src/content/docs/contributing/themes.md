---
title: "Add a theme"
description: "Themes are plain JSON validated for schema and contrast."
---

1. Copy any file from `src/themes/builtin/` and change `id`, `name` and the tokens.
2. Run `npm test`. The test checks the schema and text contrast (body text at least 7:1, secondary at least 4.6:1).

Themes are plain JSON. They cannot contain CSS, scripts or remote URLs. Images must be PNG, JPEG or WebP data URIs under 200 KB. You can also build a theme in the app: open Themes, choose Duplicate on any theme, edit it live, then Save.

Built-in palettes come from `scripts/gen-themes.mjs`. Run `node scripts/gen-themes.mjs` after you change it.
