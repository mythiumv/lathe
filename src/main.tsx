import "@fontsource-variable/manrope";
import "@fontsource-variable/nunito";
import "@fontsource-variable/roboto";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/source-serif-4";
import "./styles.css";
import "./i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import * as store from "./lib/store";

void store.load();
// Dev builds expose the store so UI tests can drive navigation over the debugging port.
if (import.meta.env.DEV) void import("./lib/api").then(({ api }) => ((window as unknown as { __lathe: unknown }).__lathe = { ...store, api }));
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
