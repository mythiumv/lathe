// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

export default defineConfig({
  site: "https://mythiumv.github.io",
  base: "/lathe",
  integrations: [
    starlight({
      title: "Lathe",
      description: "Reversible, honest Windows 10 and 11 tuning.",
      logo: { src: "./src/assets/logo.svg" },
      favicon: "/favicon.svg",
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/mythiumv/lathe" }],
      editLink: { baseUrl: "https://github.com/mythiumv/lathe/edit/main/site/" },
      customCss: ["@fontsource-variable/manrope", "./src/styles/lathe.css"],
      sidebar: [
        { label: "Using Lathe", items: ["guides/install", "guides/features", "guides/profiles", "guides/guard", "guides/apps", "guides/game-settings", "guides/sharing"] },
        { label: "Contributing", items: ["contributing/building", "contributing/tweaks", "contributing/themes", "contributing/releases"] },
      ],
    }),
  ],
});
