// The step's editing panel, in its own page: the project editor's controls, fed with what this file says.
import { createEffect } from "solid-js";
import { type Changes, type Name, type Target } from "../../core/sbview/edit";
import { type Detail, type Step } from "../../core/sbview/translate";
import { t } from "../i18n";
import { named } from "./marks";

type Shown = Parameters<NonNullable<ReturnType<typeof panelOf>>["show"]>[0];
type Panel = { show: (shown: { title: string; kind: Target["kind"]; runner?: string; fields: Target["fields"]; uses: number; rest: Detail[] }, change: (name: Name, value: string | number | null) => void, close: () => void) => void };
const panelOf = (frame: HTMLIFrameElement): Panel | undefined => (frame.contentWindow as unknown as { sbPanel?: Panel } | null)?.sbPanel;

/** What the panel shows elsewhere or changes itself, so it is not listed again. */
const COVERED = ["system_prompt", "model", "runner", "provider", "max_turns", "max_budget_usd", "timeout", "token_limit", "run", "value", "on error", "input", "answers"];

export function EditFrame(props: { step: Step; target: Target; uses: number; turn: number; changes: Changes; change: (name: Name, value: string | number | null, original: string | number | null) => void; close: () => void }) {
  let frame: HTMLIFrameElement | undefined;
  const fill = () => {
    const panel = frame && panelOf(frame);
    if (!panel) return;
    const { step, target } = props;
    const fields = target.fields.map((f) => ({ ...f, value: props.changes[`${target.id}|${f.name}`] ?? f.value }));
    const shown: Shown = { title: named(step), kind: target.kind, runner: target.runner, fields, uses: props.uses, rest: step.details.filter((d) => !COVERED.includes(d.label)) };
    panel.show(shown, (name, value) => props.change(name, value, target.fields.find((f) => f.name === name)!.value), () => props.close());
  };
  // shown again for another step, or when the values stop being true; not on each key pressed
  createEffect(() => `${props.target.id} ${props.turn}`, () => fill());
  return <iframe class="sb-edit" src="sbpanel.html" title={t("sb-edit-panel")} ref={(el) => (frame = el)} onLoad={fill} />;
}
