# Community gallery

Lathe's community gallery reads `index.json` from this folder. The gallery is off by default; users turn it on in Settings.

To share a theme or preset, open a pull request that:

1. Adds the file under `themes/` (a `.theme.json` exported from Lathe) or `presets/`.
2. Adds an entry to `index.json` with `kind` (`theme` or `preset`), `name`, `author` and the raw GitHub `url` of the file.

Every theme in this folder must pass the same schema and contrast checks as the built-in themes (`npm test` runs them).
