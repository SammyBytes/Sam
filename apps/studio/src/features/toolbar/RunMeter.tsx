import { Show } from "solid-js";
import type { RunState } from "../../domain/run";
import { Badge } from "../../ui";

const tokens = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const WORDS = { idle: "", running: "Running", done: "Done", failed: "Failed", cancelled: "Stopped" } as const;
const TONE = { idle: "idle", running: "running", done: "ok", failed: "error", cancelled: "warn" } as const;

/** How the run is going: its state, tokens so far and, when providers reported prices, what it cost. */
export function RunMeter(props: { run: RunState }) {
  return (
    <Show when={props.run.status !== "idle"}>
      <span class="run-meter" aria-live="polite">
        <Badge status={TONE[props.run.status]}>{WORDS[props.run.status]}{props.run.dryRun ? " (dry run)" : ""}</Badge>
        <span class="run-meter__figure">{tokens(props.run.usage.inputTokens + props.run.usage.outputTokens)} tokens</span>
        <Show when={props.run.priced}><span class="run-meter__figure">${props.run.usage.costUsd.toFixed(4)}</span></Show>
      </span>
    </Show>
  );
}
