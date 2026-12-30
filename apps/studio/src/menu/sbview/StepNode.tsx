// A step on the board, drawn one of two ways: a square with its name, or the editor's card with what it was told.
import { Show } from "solid-js";
import { type Cards, type Placed, type Shape } from "../../core/sbview/layout";
import { type State } from "../../core/sbview/live";
import { type Step } from "../../core/sbview/translate";
import { t } from "../i18n";
import { Mark, named } from "./marks";

/** What says most about a step in two lines: what it was told, or else what it works on. */
const TELLS = ["system_prompt", "system_prompt_file", "run", "url", "value", "input", "arguments", "parameters", "title", "record"];
const gist = (step: Step) => TELLS.map((label) => step.details.find((d) => d.label === label)?.value).find(Boolean) ?? "";

const STACK = "M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4";

type Props = { node: Placed; cards: Cards; shape: Shape; picked: boolean; dim: boolean; state: State | undefined; pick: (step: Step) => void; press: (e: PointerEvent, step: Step) => void };

/** A folded group, under the name it was given. */
export function GroupNode(props: { node: Placed; shape: Shape; name: string; dim: boolean; state: State | undefined; open: () => void; press: (e: PointerEvent, step: Step) => void }) {
  const count = () => t("sb-steps", { count: props.node.folded!.count });
  const answers = () => props.node.folded!.answers?.map((a) => (a.say === "value" ? a.text : t(`sb-${a.say}`))).join(" · ");
  // a folded question keeps its shape, so the flow reads the same with it shut
  if (props.node.folded?.answers) return (
    <button type="button" class="sb__node sb__node--ask" data-step={props.node.step.key} data-dim={props.dim ? "" : undefined} data-run={props.state} aria-expanded="false" title={`${props.name} — ${t("sb-unfold")}`} aria-label={`${props.name}, ${answers()}, ${count()}. ${t("sb-unfold")}`}
      style={{ left: `${props.node.x}px`, top: `${props.node.y}px`, width: `${props.shape.w}px`, height: `${props.shape.h}px` }} onPointerDown={(e) => props.press(e, props.node.step)} onClick={props.open}>
      {/* as tall as a step's square, with its count where a step has its name: the wires meet it like any step */}
      <span class="sb__ask" style={{ width: `${props.node.folded.width}px`, height: `${props.shape.box}px` }}>
        <span>{props.name}</span><small>{answers()}</small><Show when={!props.shape.named}><small>{count()}</small></Show>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
      </span>
      <Show when={props.shape.named}><span class="sb__name">{count()}</span></Show>
    </button>
  );
  return (
    <button type="button" class="sb__node sb__node--group" data-step={props.node.step.key} data-dim={props.dim ? "" : undefined} data-run={props.state} title={`${props.name} — ${t("sb-unfold")}`} aria-label={`${props.name}, ${count()}. ${t("sb-unfold")}`}
      style={{ left: `${props.node.x}px`, top: `${props.node.y}px`, width: `${props.shape.w}px`, height: `${props.shape.h}px` }} onPointerDown={(e) => props.press(e, props.node.step)} onClick={props.open}>
      <span class={props.shape.named ? "sb__square" : "sb__card sb__card--group"}><svg class="sb__shape" viewBox="0 0 24 24" aria-hidden="true"><path d={STACK} /></svg><Show when={!props.shape.named}><b>{props.name}</b><small>{count()}</small></Show></span>
      <Show when={props.shape.named}><span class="sb__name">{count()}</span></Show>
    </button>
  );
}

export function StepNode(props: Props) {
  const step = () => props.node.step;
  const model = () => step().details.find((d) => d.label === "model")?.value;
  const answers = () => step().details.find((d) => d.label === "answers")?.value.split(", ") ?? [];
  const label = () => [named(step()), step().when ? t("sb-only-if", { when: step().when! }) : "", props.state ? t(`sb-state-${props.state}`) : ""].filter(Boolean).join(" · ");
  return (
    <button type="button" class="sb__node" data-step={step().key} data-dim={props.dim ? "" : undefined} data-run={props.state} data-cards={props.cards} data-kind={step().kind} data-optional={step().when && !props.node.asked ? "" : undefined} aria-pressed={props.picked ? "true" : "false"}
      title={label()} aria-label={label()} style={{ left: `${props.node.x}px`, top: `${props.node.y}px`, width: `${props.shape.w}px`, height: `${props.shape.h}px` }} onPointerDown={(e) => props.press(e, step())} onClick={() => props.pick(step())}>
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
      <Show when={step().when && !props.node.asked}><i class="sb__dot" /></Show>
    </button>
  );
}
