import "./drop";
import { language, t } from "./i18n";
import "@fontsource-variable/geist";
import "../tokens/tokens.css";
import "../styles/theme.css";
import "./style.css";
import "./disk";
import "./keys";
import "./runner";
import { Show } from "solid-js";
import { render } from "@solidjs/web";
import { Rail, Sidebar, Switcher } from "./menus";
import { RowMenu } from "./RowMenu";
import { UpdateNotice } from "./UpdateNotice";
import { look } from "./update";
import { NewsDialog, NewsPage, TryHint } from "./WhatsNew";
import { greet } from "./news";
import { backend } from "./backend";
import { shortcut } from "./shortcuts";
import { Home, Keys, NewProject, Editors, Settings, Help, Learn } from "./pages";
import { SbView } from "./sbview/SbView";
import { refresh, creating, sbFile, page, projects, rowMenu, setToast, toast, variant } from "./state";

window.addEventListener("keydown", shortcut);
// the window's "save page" would keep a screen without its style: the editor saves runs itself
window.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") e.preventDefault(); });
// a panel inside a frame asks for the whole window: only its own frame is stretched over the menu
window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin || event.data?.type !== "sam-focus") return;
  const frame = [...document.querySelectorAll("iframe")].find((f) => f.contentWindow === event.source);
  frame?.toggleAttribute("data-focus", event.data.on === true);
});

function App() {
  return (
    <main class="shell" data-variant={variant()}>
      <Show when={variant() === "sidebar"}><Sidebar /></Show>
      <Show when={variant() === "rail"}><Rail /></Show>
      <Show when={variant() === "switcher"}><Switcher /></Show>
      <div class="main">
        <Show when={page() === "home"}><Home /></Show>
        <Editors />
        <Show when={page() === "keys"}><Keys /></Show>
        <Show when={page() === "settings"}><Settings /></Show>
        <Show when={page() === "help"}><Help /></Show>
        <Show when={page() === "learn"}><Learn /></Show>
        <Show when={page() === "news"}><NewsPage /></Show>
        <Show when={page() === "sb" && sbFile()} keyed>{(file) => <SbView file={file} />}</Show>
      </div>
      <Show when={rowMenu()} keyed>{(at) => <RowMenu {...at} />}</Show>
      <Show when={creating()}><NewProject /></Show>
      <UpdateNotice />
      <NewsDialog />
      <TryHint />
      <Show when={toast()} keyed>{(note) => <div class="toast" role="status">{note.text}<Show when={note.undo}><button type="button" class="link" onClick={() => { note.undo!(); setToast(null); }}>{t("undo")}</button></Show></div>}</Show>
    </main>
  );
}

document.documentElement.lang = language();
void refresh();
void look();
void backend.version().then((current) => current && greet(current, projects().length > 0));
render(() => <App />, document.getElementById("root")!);
