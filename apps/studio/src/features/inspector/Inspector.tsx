// The side panel of the selected step: its name at the top and, below, the panel of its kind.

import { createSignal, Show } from "solid-js";
import { rename as renameStep } from "../../core/graph";
import { KIND } from "../../core/presets";
import { advices, change, flow, now } from "../../state/store";
import { Advices } from "./Advices";
import { KeyPaste } from "../providers/KeyPaste";
import { ProfilePick } from "../providers/ProfilePick";
import { Mark } from "../../ui/Mark";
import { AgentPanel } from "./agent/AgentPanel";
import { ApiPanel } from "./api/ApiPanel";
import { ApprovePanel } from "./ApprovePanel";
import { CheckPanel } from "./CheckPanel";
import { DecisionPanel } from "./DecisionPanel";
import { EachPanel } from "./EachPanel";
import { EndPanel } from "./EndPanel";
import { RepeatPanel } from "./RepeatPanel";
import { useStep } from "./shared";
import { StartPanel } from "./StartPanel";
import { tr } from "../../i18n";

export function Inspector(props: { id: string; onClose: () => void; onRemove: () => void }) {
  const { step } = useStep(() => props.id);
  const [clash, setClash] = createSignal("");
  /** Renaming a step keeps everything that reads it pointing at it. */
  const rename = (name: string) => {
    const clean = name.replace(/[.{}:]/g, "");
    if (!clean.trim()) return;
    if (Object.values(now().steps).some((s) => s.id !== props.id && s.name === clean)) return setClash(clean);
    setClash("");
    change((f) => renameStep(f, props.id, clean), `${props.id}-name`);
  };
  /** Writing the answer gets the room it needs. */
  const [shaping, setShaping] = createSignal(false);

  return (
    <Show when={flow().steps[props.id]}>
      <aside class="bench bench--side" aria-label={tr("step-of", { name: step().name })} data-kind={step().kind} data-shaping={shaping() && step().kind === "agent" ? "" : undefined}>
        <header class="bench__head">
          <Show when={step().kind === "agent"} fallback={<span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={step().icon || KIND[step().kind].icon} /></svg></span>}><Mark id={step().provider} /></Show>
          <label class="bench__title">
            <input aria-label={tr("step-name")} title={tr("step-rename")} placeholder={tr("step-name-ask")} size={Math.max(6, step().name.length + 1)} value={step().name} readonly={step().kind === "start"} onChange={(e) => rename(e.currentTarget.value)} />
            <Show when={step().kind !== "start"}><svg class="icon bench__pencil" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg></Show>
          </label>
          <Show when={clash() && step().kind !== "agent"}><small>{tr("name-taken", { name: clash()! })}</small></Show>
          <span class="bench__space" />
          <Show when={step().kind !== "start"}><button type="button" class="bench__remove" onClick={props.onRemove}>{tr("remove")}</button></Show>
          <button type="button" class="bench__close" aria-label={tr("close")} onClick={props.onClose}>{tr("done")}</button>
        </header>
        <div class="bench__body">
          <Advices list={advices().filter((a) => a.id === props.id)} />
          <Show when={step().kind === "start"}><StartPanel /></Show>
          <Show when={step().kind === "agent"}><AgentPanel id={props.id} rename={rename} shaping={shaping()} onShaping={setShaping} /></Show>
          <Show when={step().kind === "api"}><ApiPanel id={props.id} /></Show>
          <Show when={step().kind === "check"}><CheckPanel id={props.id} /></Show>
          <Show when={step().kind === "if"}><DecisionPanel id={props.id} /></Show>
          <Show when={step().kind === "each"}><EachPanel id={props.id} /></Show>
          <Show when={step().kind === "repeat"}><RepeatPanel id={props.id} /></Show>
          <Show when={step().kind === "approve"}><ApprovePanel id={props.id} /></Show>
          <Show when={step().kind === "end"}><EndPanel id={props.id} /></Show>
        </div>
        {/* what it takes to use it for real comes after what it does */}
        <Show when={step().kind === "agent"}><footer class="bench__key"><ProfilePick id={props.id} /><KeyPaste id={step().provider} /></footer></Show>
      </aside>
    </Show>
  );
}
