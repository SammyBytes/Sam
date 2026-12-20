import { Show } from "solid-js";
import type { StepState } from "../domain/run";
import "./hover.css";

/** How much of a prompt or answer the hover shows; the details panel shows all of it. Fixed for now: it becomes a setting later. */
const PREVIEW_CHARS = 280;

const clip = (text: string): string => (text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text);

/** What a call is doing, shown over its card on hover: what it was asked and, as it arrives, what it answered. */
export function HoverPreview(props: { step: StepState }) {
  const failed = () => props.step.status === "failed";
  return (
    <div class="hover-preview" role="tooltip">
      <Show when={props.step.prompt}>
        <div class="hover-preview__label">Asked</div>
        <p class="hover-preview__text">{clip(props.step.prompt!)}</p>
      </Show>
      <Show
        when={props.step.output ?? (failed() ? props.step.errorMessage ?? props.step.error : undefined)}
        fallback={<Show when={props.step.status === "running"}><div class="hover-preview__label hover-preview__label--working">Working…</div></Show>}
      >
        <div class="hover-preview__label">{failed() ? "Failed" : "Answered"}</div>
        <p class={["hover-preview__text", { "hover-preview__text--error": failed() }]}>{clip((props.step.output ?? props.step.errorMessage ?? props.step.error)!)}</p>
      </Show>
    </div>
  );
}
