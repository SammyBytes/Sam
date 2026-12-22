import "@fontsource-variable/geist";
import "../../src/tokens/tokens.css";
import "../styles/theme.css";
import "./style.css";
import { For, Show } from "solid-js";
import { render } from "@solidjs/web";
import { Rail, Sidebar, Switcher } from "./menus";
import { RowMenu } from "./RowMenu";
import { focusSearch } from "./search";
import { Home, Keys, NewProject, ProjectPage } from "./pages";
import { collapsed, creating, page, rowMenu, searching, setCollapsed, setCreating, setRowMenu, setSearching, setToast, setVariant, toast, variant, type Variant } from "./state";

const VARIANTS: [Variant, string][] = [["sidebar", "A · Sidebar"], ["rail", "B · Rail + panel"], ["switcher", "C · Switcher"]];

window.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); setCollapsed(!collapsed()); }
  else if (mod && e.key.toLowerCase() === "n") { e.preventDefault(); setCreating(true); }
  else if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); if (variant() === "switcher") setSearching(!searching()); else { setCollapsed(false); focusSearch(); } }
  else if (e.key === "Escape") { setCreating(false); setSearching(false); setRowMenu(null); }
});
window.addEventListener("pointerdown", (e) => {
  const at = e.target as HTMLElement;
  if (!at.closest(".popup, .row__more")) setRowMenu(null);
  if (!at.closest(".drop, .switch, .popup")) setSearching(false);
});

function App() {
  return (
    <main class="shell" data-variant={variant()}>
      <Show when={variant() === "sidebar"}><Sidebar /></Show>
      <Show when={variant() === "rail"}><Rail /></Show>
      <Show when={variant() === "switcher"}><Switcher /></Show>
      <div class="main">
        <Show when={page() === "home"}><Home /></Show>
        <Show when={page() === "project"}><ProjectPage /></Show>
        <Show when={page() === "keys"}><Keys /></Show>
        <Show when={page() === "settings" || page() === "help"}><div class="page"><p class="none">{page() === "help" ? "Help" : "Settings"} is not part of this prototype.</p></div></Show>
      </div>
      <Show when={rowMenu()} keyed>{(at) => <RowMenu {...at} />}</Show>
      <Show when={creating()}><NewProject /></Show>
      <Show when={toast()} keyed>{(t) => <div class="toast" role="status">{t.text}<Show when={t.undo}><button type="button" class="link" onClick={() => { t.undo!(); setToast(null); }}>Undo</button></Show></div>}</Show>
      <div class="compare" role="group" aria-label="Menu variant" hidden={page() === "project"}>
        <For each={VARIANTS}>{([id, label]) => <button type="button" aria-pressed={variant() === id ? "true" : "false"} onClick={() => { setVariant(id); setCollapsed(false); setSearching(false); location.hash = id; }}>{label}</button>}</For>
        <button type="button" aria-pressed={location.search.includes("empty") ? "true" : "false"} onClick={() => (location.search = location.search.includes("empty") ? "" : "empty")}>First run</button>
      </div>
    </main>
  );
}

render(() => <App />, document.getElementById("root")!);
