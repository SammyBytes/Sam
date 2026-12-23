import { language, t } from "./i18n";
import "@fontsource-variable/geist";
import "../../src/tokens/tokens.css";
import "../styles/theme.css";
import "./style.css";
import "./disk";
import "./keys";
import "./runner";
import { Show } from "solid-js";
import { render } from "@solidjs/web";
import { Rail, Sidebar, Switcher } from "./menus";
import { RowMenu } from "./RowMenu";
import { shortcut } from "./shortcuts";
import { Home, Keys, NewProject, ProjectPage, Settings } from "./pages";
import { refresh, creating, page, rowMenu, setRowMenu, setSearching, setToast, toast, variant } from "./state";

window.addEventListener("keydown", shortcut);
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
        <Show when={page() === "settings"}><Settings /></Show>
        <Show when={page() === "help"}><div class="page"><p class="none">{t("no-help")}</p></div></Show>
      </div>
      <Show when={rowMenu()} keyed>{(at) => <RowMenu {...at} />}</Show>
      <Show when={creating()}><NewProject /></Show>
      <Show when={toast()} keyed>{(note) => <div class="toast" role="status">{note.text}<Show when={note.undo}><button type="button" class="link" onClick={() => { note.undo!(); setToast(null); }}>{t("undo")}</button></Show></div>}</Show>
    </main>
  );
}

document.documentElement.lang = language();
void refresh();
render(() => <App />, document.getElementById("root")!);
