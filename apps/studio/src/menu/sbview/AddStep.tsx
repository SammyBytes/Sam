// One more step after the picked one: asking a person, or calling again something the file already declares.
import { For, Show, createSignal } from "solid-js";
import { type Added } from "../../core/sbview/edit";
import { t } from "../i18n";

export function AddStep(props: { after: string; agents: string[]; checks: string[]; add: (what: Added) => void }) {
  const [open, setOpen] = createSignal(false);
  const pick = (what: Added) => { setOpen(false); props.add(what); };
  return (
    <div class="sb-add">
      <Show when={open()}>
        <div class="sb-add__menu" role="menu">
          <button type="button" role="menuitem" onClick={() => pick({ kind: "approve", question: t("sb-add-question") })}><b>{t("sb-add-approve")}</b><small>{t("sb-add-approve-note")}</small></button>
          <For each={props.checks}>{(name) => <button type="button" role="menuitem" onClick={() => pick({ kind: "check", name })}><b>{name}</b><small>{t("sb-kind-check")}</small></button>}</For>
          <For each={props.agents}>{(name) => <button type="button" role="menuitem" onClick={() => pick({ kind: "agent", name })}><b>{name}</b><small>{t("sb-kind-agent")}</small></button>}</For>
        </div>
      </Show>
      <button type="button" class="button button--primary" aria-expanded={open() ? "true" : "false"} onClick={() => setOpen(!open())}>+ {t("sb-add-after", { name: props.after })}</button>
    </div>
  );
}
