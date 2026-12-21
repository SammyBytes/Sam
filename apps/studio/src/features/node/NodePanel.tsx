import { For, Show } from "solid-js";
import type { BranchStep, ForStep, LoopStep, Step } from "../../domain/plan";
import { nodeRun, type RunState } from "../../domain/run";
import type { FlowSession } from "../../state/flow";
import { Badge, Button, Panel, type Status } from "../../ui";
import { RemoveStep } from "./RemoveStep";
import { Settings } from "./Settings";
import { StepSettings } from "./StepSettings";
import "./node.css";

const STATUS: Record<string, Status> = { running: "running", ok: "ok", failed: "error" };
const KIND = { agent: "Agent", check: "Check", branch: "Condition", loop: "Loop", for: "For each" } as const;

/** A step's own settings, as short label/value rows. */
function facts(step: Step): [string, string][] {
  switch (step.kind) {
    case "agent":
      return [
        ["Agent", step.agent],
        ...(step.runner ? [["Runner", step.runner] as [string, string]] : []),
        ...(step.provider ? [["Provider", step.provider] as [string, string]] : []),
        ...(step.model ? [["Model", step.model] as [string, string]] : []),
        ["Answers as", step.variant === "unsafe" ? "free text" : step.schema ?? "any shape"],
      ];
    case "check": return [["Check", step.name], ...(step.command ? [["Runs", step.command] as [string, string]] : [])];
    case "branch": return [["If", step.condition]];
    case "loop": return [["Up to", `${step.maxRounds} rounds`]];
    case "for": return [["Each", `${step.iterator} in ${step.iterable}`], ["Mode", step.parallel ? "in parallel" : "one at a time"]];
  }
}

/** The step when it is a decision, a loop or a for-each: the cards whose behaviour is a condition or a count. */
const flowControl = (step: Step | null): BranchStep | LoopStep | ForStep | null => (step && (step.kind === "branch" || step.kind === "loop" || step.kind === "for") ? step : null);

const tokens = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** What a node is and, once a run touched it, what happened there: status, time, cost, and the text exchanged. */
export function NodePanel(props: { title: string; step: Step | null; run: RunState; id: string; session?: FlowSession; onClose: () => void }) {
  const view = () => nodeRun(props.run, props.id);
  const step = () => props.run.steps[props.id];
  return (
    <aside class="node-panel" data-tour="panel" aria-label={`Details of ${props.title}`}>
      <Panel title={props.title} actions={<Button size="sm" variant="ghost" icon="x" label="Close details" onClick={props.onClose} />}>
        <Show when={props.step}>
          <div class="node-panel__kind">{KIND[props.step!.kind]}</div>
          <dl class="node-panel__facts">
            <For each={facts(props.step!)} keyed={false}>
              {(row) => (<><dt>{row()[0]}</dt><dd>{row()[1]}</dd></>)}
            </For>
          </dl>
        </Show>
        <Show when={props.session?.arrange.editing() && props.step?.kind === "agent" ? (props.step as { agent: string }).agent : null} keyed>
          {(agent) => <Settings session={props.session!} agent={agent} />}
        </Show>
        <Show when={props.session?.arrange.editing() ? flowControl(props.step) : null} keyed>
          {(step) => <StepSettings session={props.session!} step={step} />}
        </Show>
        <Show when={props.session?.arrange.editing() && props.step ? props.id : null} keyed>
          {(id) => <RemoveStep session={props.session!} id={id} onRemoved={props.onClose} />}
        </Show>
        <Show when={view().status}>
          <h3 class="node-panel__heading">This run</h3>
          <div class="node-panel__row">
            <Badge status={STATUS[view().status!]!}>{view().status}</Badge>
            <Show when={view().note}><span class="node-panel__muted">{view().note}</span></Show>
            <Show when={step()?.durationMs !== undefined}><span class="node-panel__muted">{step()!.durationMs! >= 1000 ? `${(step()!.durationMs! / 1000).toFixed(1)} s` : `${step()!.durationMs} ms`}</span></Show>
            <Show when={step()?.usage}><span class="node-panel__muted">{tokens(step()!.usage!.inputTokens + step()!.usage!.outputTokens)} tokens{step()!.usage!.costUsd !== null ? ` · $${step()!.usage!.costUsd!.toFixed(4)}` : ""}</span></Show>
          </div>
          <Show when={step()?.retry}><p class="node-panel__note">Retrying after {step()!.retry!.reason} (attempt {step()!.retry!.attempt}).</p></Show>
          <Show when={step()?.errorMessage ?? step()?.error}><pre class="node-panel__text node-panel__text--error">{step()!.errorMessage ?? step()!.error}</pre></Show>
          <Show when={step()?.prompt}><h3 class="node-panel__heading">Asked</h3><pre class="node-panel__text">{step()!.prompt}</pre></Show>
          <Show when={step()?.output}><h3 class="node-panel__heading">Answered</h3><pre class="node-panel__text">{step()!.output}</pre></Show>
        </Show>
        <Show when={!view().status && props.run.status !== "idle"}><p class="node-panel__muted">The run has not reached this step.</p></Show>
      </Panel>
    </aside>
  );
}
