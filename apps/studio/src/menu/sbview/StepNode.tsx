// A step on the board, drawn one of two ways: a square with its name, or the editor's card with what it was told.
import { Show } from "solid-js";
import { type Cards, type Placed, type Shape } from "../../core/sbview/layout";
import { type Step } from "../../core/sbview/translate";
import { t } from "../i18n";
import { Mark, named } from "./marks";

/** What says most about a step in two lines: what it was told, or else what it works on. */
const TELLS = ["system_prompt", "system_prompt_file", "run", "url", "value", "input", "arguments", "parameters", "title", "record"];
const gist = (step: Step) => TELLS.map((label) => step.details.find((d) => d.label === label)?.value).find(Boolean) ?? "";

export function StepNode(props: { node: Placed; cards: Cards; shape: Shape; picked: boolean; pick: (step: Step) => void }) {
  const step = () => props.node.step;
  const model = () => step().details.find((d) => d.label === "model")?.value;
  const answers = () => step().details.find((d) => d.label === "answers")?.value.split(", ") ?? [];
  const label = () => (step().when ? `${named(step())} · ${t("sb-only-if", { when: step().when! })}` : named(step()));
  return (
    <button type="button" class="sb__node" data-cards={props.cards} data-kind={step().kind} data-optional={step().when ? "" : undefined} aria-pressed={props.picked ? "true" : "false"}
      title={label()} aria-label={label()} style={{ left: `${props.node.x}px`, top: `${props.node.y}px`, width: `${props.shape.w}px`, height: `${props.shape.h}px` }} onClick={() => props.pick(step())}>
      <Show when={props.cards === "detailed"} fallback={<><span class="sb__square"><Mark step={step()} /></span><span class="sb__name">{named(step())}</span></>}>
        <span class="sb__card">
          <span class="sb__cardhead"><span class="sb__cardmark"><Mark step={step()} /></span><span class="sb__cardnames"><b>{named(step())}</b><small>{[t(`sb-kind-${step().kind}`), model()].filter(Boolean).join(" · ")}</small></span></span>
          <span class="sb__gist">{gist(step())}</span>
          <span class="sb__cardfoot">
            <Show when={step().when}><span class="pill sb__only">{t("sb-only-if", { when: step().when! })}</span></Show>
            <Show when={!step().when && answers()[0]}><span class="pill">{answers()[0]}</span><Show when={answers().length > 1}><span class="pill">+{answers().length - 1}</span></Show></Show>
          </span>
        </span>
      </Show>
      <Show when={props.node.order}><i class="sb__order">{props.node.order}</i></Show>
      <Show when={step().when}><i class="sb__dot" /></Show>
    </button>
  );
}
