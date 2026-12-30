// A step's own drawing, and the words for it.
import { Show } from "solid-js";
import { LOGOS } from "../../core/logos";
import { KIND } from "../../core/presets";
import { type ProviderId } from "../../core/providers";
import { type Step, type StepKind } from "../../core/sbview/translate";
import { t } from "../i18n";

const SHAPES: Record<Exclude<StepKind, "agent">, string> = {
  start: KIND.start.icon, check: KIND.check.icon, api: KIND.api.icon, approve: KIND.approve.icon, end: KIND.end.icon, mcp: KIND.api.icon,
  publish: "M12 19V5M6 11l6-6 6 6", store: "M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0", flow: KIND.each.icon, code: "M9 7l-5 5 5 5M15 7l5 5-5 5",
};

export const named = (step: Step) => (step.kind === "start" || step.kind === "end" ? t(`sb-${step.kind}`) : step.name);

export function Mark(props: { step: Step }) {
  const logo = () => (props.step.kind === "agent" ? LOGOS[(props.step.by ?? "").toLowerCase() as ProviderId] : undefined);
  return (
    <Show when={logo()} fallback={<svg class="sb__shape" viewBox="0 0 24 24" aria-hidden="true"><path d={props.step.kind === "agent" ? KIND.agent.icon : SHAPES[props.step.kind]} /></svg>}>
      <svg class="sb__logo" viewBox="0 0 24 24" aria-hidden="true"><path d={logo()} /></svg>
    </Show>
  );
}
