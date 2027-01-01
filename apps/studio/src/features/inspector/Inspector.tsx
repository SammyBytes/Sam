import type { Shaped } from "./shared";
// The side panel of the selected step: its name at the top and, below, the panel of its kind.

import { createEffect, createSignal, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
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
import { useStep, type Can } from "./shared";
import { StartPanel } from "./StartPanel";
import type { Locks } from "../../core/sbview/rights";
import { tr } from "../../i18n";
import { focused, setFocused } from "../../state/tabs";
import { askFocus } from "../../state/focus";

export function Inspector(props: { id: string; onClose: () => void; onRemove: () => void;
  /** Set for a step of a hand-written `.sb`: what of it can be changed. Its name cannot, nor can it be removed. */
  can?: Can;
  /** A step of the file this editor has no panel for: only what is passed in is shown. */
  plain?: boolean;
  /** Shown first, then below the step's own panel; `limits` goes with an agent's limits. */
  top?: JSX.Element; below?: JSX.Element; limits?: JSX.Element; message?: JSX.Element; shape?: Shaped; locks?: Locks }) {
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
  // the window around the panel is told, since the panel may be inside a frame
  createEffect(() => focused(), (on) => { askFocus(on); return () => askFocus(false); });

  return (
    <Show when={flow().steps[props.id]}>
      <aside class="bench bench--side" data-focus={focused() ? "" : undefined} aria-label={tr("step-of", { name: step().name })} data-kind={step().kind}>
        <header class="bench__head">
          <Show when={step().kind === "agent"} fallback={<span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={step().icon || KIND[step().kind].icon} /></svg></span>}><Mark id={step().provider} /></Show>
          <label class="bench__title">
            <input aria-label={tr("step-name")} title={tr("step-rename")} placeholder={tr("step-name-ask")} size={Math.max(6, step().name.length + 1)} value={step().name} readonly={step().kind === "start" || Boolean(props.can)} onChange={(e) => rename(e.currentTarget.value)} />
            <Show when={step().kind !== "start" && !props.can}><svg class="icon bench__pencil" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg></Show>
          </label>
          <Show when={clash() && step().kind !== "agent"}><small>{tr("name-taken", { name: clash()! })}</small></Show>
          <span class="bench__space" />
          <Show when={step().kind !== "start" && !props.can}><button type="button" class="bench__remove" onClick={props.onRemove}>{tr("remove")}</button></Show>
          <button type="button" class="bench__focus" aria-pressed={focused() ? "true" : "false"} aria-label={tr(focused() ? "focus-exit" : "focus-mode")} title={tr(focused() ? "focus-exit" : "focus-mode")} onClick={() => setFocused(!focused())}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={focused() ? "M19 10h-5V5M14 10l6-6M5 14h5v5M10 14l-6 6" : "M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6"} /></svg></button>
          <button type="button" class="bench__close" aria-label={tr("close")} onClick={() => { setFocused(false); props.onClose(); }}>{tr("done")}</button>
        </header>
        <div class="bench__body">
          <Show when={!props.can}><Advices list={advices().filter((a) => a.id === props.id)} /></Show>
          {props.top}
          <Show when={!props.plain}>
            <Show when={step().kind === "start"}><StartPanel /></Show>
            <Show when={step().kind === "agent"}><AgentPanel id={props.id} rename={rename} can={props.can} limits={props.limits} message={props.message} shape={props.shape} locks={props.locks} /></Show>
            <Show when={step().kind === "api"}><ApiPanel id={props.id} /></Show>
            <Show when={step().kind === "check"}><CheckPanel id={props.id} can={props.can} /></Show>
            <Show when={step().kind === "if"}><DecisionPanel id={props.id} /></Show>
            <Show when={step().kind === "each"}><EachPanel id={props.id} /></Show>
            <Show when={step().kind === "repeat"}><RepeatPanel id={props.id} /></Show>
            <Show when={step().kind === "approve"}><ApprovePanel id={props.id} can={props.can} /></Show>
            <Show when={step().kind === "end"}><EndPanel id={props.id} /></Show>
          </Show>
          {props.below}
        </div>
        {/* what it takes to use it for real comes after what it does */}
        <Show when={step().kind === "agent" && !props.plain}><footer class="bench__key"><Show when={!props.can}><ProfilePick id={props.id} /></Show><KeyPaste id={step().provider} /></footer></Show>
      </aside>
    </Show>
  );
}
