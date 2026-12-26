import { For, Show, createEffect, createSignal } from "solid-js";
import { Layer } from "../ui/layers";
import { addFlow, dropFlow, editorId, front, lookForFlows, show, tabs } from "./flows";
import { t } from "./i18n";
import { busy, forgetEditor } from "./running";
import { say } from "./state";

/** The flows of the project on screen, above its editor. */
export function FlowTabs(props: { folder: string }) {
  const [asking, setAsking] = createSignal<string | null>(null);
  const fail = (error: unknown) => say(String(error));
  createEffect(() => props.folder, (folder) => void lookForFlows(folder).catch(fail));
  const list = () => tabs()[props.folder] ?? [];
  const titleOf = (name: string) => list().find((x) => x.name === name)?.title ?? name;
  const ask = (name: string) => (busy().includes(editorId(props.folder, name)) ? say(t("flow-busy")) : setAsking(name));
  const remove = (name: string) => {
    setAsking(null);
    void dropFlow(props.folder, name).then(() => forgetEditor(editorId(props.folder, name)), fail);
  };
  return (
    <nav class="tabs" aria-label={t("flows")}>
      <For each={list().map((x) => x.name)}>
        {(name) => (
          <span class="tab" data-on={front(props.folder) === name ? "" : undefined}>
            <button type="button" aria-current={front(props.folder) === name ? "page" : undefined} onClick={() => show(props.folder, name)}>{titleOf(name)}</button>
            <Show when={name && front(props.folder) === name}><button type="button" class="tab__drop" aria-label={t("flow-remove", { name: titleOf(name) })} title={t("flow-remove", { name: titleOf(name) })} onClick={() => ask(name)}>✕</button></Show>
          </span>
        )}
      </For>
      <button type="button" hidden={props.folder.endsWith(".sb")} class="tab__add" aria-label={t("flow-new")} title={t("flow-new")} onClick={() => void addFlow(props.folder).catch(fail)}>+</button>
      <Show when={asking()} keyed>
        {(name) => (
          <div class="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) setAsking(null); }}>
            <Layer close={() => setAsking(null)} modal />
            <div class="dialog" role="dialog" aria-label={t("flow-remove", { name: titleOf(name) })}>
              <h2>{t("flow-remove", { name: titleOf(name) })}</h2>
              <p class="hint">{t("flow-remove-note")}</p>
              <footer><button type="button" class="button" onClick={() => setAsking(null)}>{t("cancel")}</button><button type="button" class="button button--primary" onClick={() => remove(name)}>{t("remove")}</button></footer>
            </div>
          </div>
        )}
      </Show>
    </nav>
  );
}
