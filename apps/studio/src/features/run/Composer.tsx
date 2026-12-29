// The message to the agents, written and given files like in a chat.
import { For, Show, createEffect } from "solid-js";
import { dragging, pickAndAttach } from "../../state/attach";
import { change, flow, project } from "../../state/store";
import { tr } from "../../i18n";

const PICTURE = /\.(png|jpe?g|gif|webp|svg)$/i;

export function Composer(props: { value: string; label: string; onInput: (text: string) => void }) {
  const files = () => flow().focus ?? [];
  let box: HTMLTextAreaElement | undefined;
  // as tall as what is written, up to the style's limit
  createEffect(() => props.value, () => queueMicrotask(() => {
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight + 2}px`;
  }));
  const drop = (path: string) => change((f) => ({ ...f, focus: f.focus?.filter((x) => x !== path) }));
  return (
    <div class="composer" data-over={dragging() ? "" : undefined}>
      <Show when={files().length}>
        <ul class="composer__files">
          <For each={files()}>{(path) => (
            <li title={path}><i data-picture={PICTURE.test(path) ? "" : undefined}>{PICTURE.test(path) ? "🖼" : "📄"}</i><span>{path}</span><button type="button" aria-label={tr("remove")} onClick={() => drop(path)}>×</button></li>
          )}</For>
        </ul>
      </Show>
      <textarea ref={(el) => (box = el)} rows="3" aria-label={props.label} placeholder={tr("input-hint")} value={props.value} onInput={(e) => props.onInput(e.currentTarget.value)} />
      <Show when={project}>
        <div class="composer__bar">
          <button type="button" class="composer__add" aria-label={tr("work-add-files")} title={tr("work-add-files")} onClick={() => void pickAndAttach()}>+</button>
          <small>{tr("attach-hint")}</small>
        </div>
      </Show>
    </div>
  );
}
