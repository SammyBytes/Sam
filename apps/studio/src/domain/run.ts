// What a run did, as streamed by `sam run --events`, and the state it adds up to.

export type Usage = { inputTokens: number; outputTokens: number; costUsd: number | null };

/** What a run did. `t` is milliseconds since the run began, as sam reported it, or as the session heard it when sam did not. */
export type RunEvent = (
  | { type: "run:start"; flow: string; dryRun: boolean }
  | { type: "step:start"; node: string; kind: "agent" | "check"; name: string; prompt?: string }
  | { type: "step:retry"; node: string; attempt: number; reason: string; delayMs: number }
  | { type: "step:end"; node: string; ok: boolean; durationMs: number; usage: Usage | null; error?: string; errorMessage?: string; output?: string }
  | { type: "mark"; node: string; phase: "then" | "else" | "enter" | "iteration" | "exit" }
  | { type: "run:end"; ok: boolean; exitCode: number; usage: Usage | null; error?: string }
  /** Not from sam: the person stopped the run, or the stream ended without `run:end`. */
  | { type: "run:stopped" }
) & { t?: number };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (o: Obj, k: string): string | null => (typeof o[k] === "string" ? (o[k] as string) : null);
const count = (o: Obj, k: string): number | null => (typeof o[k] === "number" ? (o[k] as number) : null);

function usageOf(value: unknown): Usage | null {
  const o = isObj(value) ? (isObj(value.totals) ? value.totals : value) : null;
  if (!o) return null;
  return { inputTokens: count(o, "inputTokens") ?? 0, outputTokens: count(o, "outputTokens") ?? 0, costUsd: count(o, "costUsd") };
}

const PHASES = ["then", "else", "enter", "iteration", "exit"] as const;

/** Reads one line of the stream. `null` for anything that is not an event this app knows (newer events are ignored, not fatal). */
export function parseRunEvent(line: string): RunEvent | null {
  const event = parseKnown(line);
  if (!event) return null;
  const t = Number((JSON.parse(line) as Obj).t);
  return Number.isFinite(t) ? { ...event, t } : event;
}

function parseKnown(line: string): RunEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isObj(value)) return null;
  const type = text(value, "type");
  const node = text(value, "node");
  switch (type) {
    case "run:start":
      return { type, flow: text(value, "flow") ?? "", dryRun: value.dry_run === true };
    case "step:start": {
      const kind = text(value, "kind");
      return node && (kind === "agent" || kind === "check") ? { type, node, kind, name: text(value, "name") ?? "", prompt: text(value, "prompt") ?? undefined } : null;
    }
    case "step:retry":
      return node ? { type, node, attempt: count(value, "attempt") ?? 1, reason: text(value, "reason") ?? "", delayMs: count(value, "delay_ms") ?? 0 } : null;
    case "step:end": {
      const error = isObj(value.error) ? text(value.error, "code") ?? undefined : undefined;
      const errorMessage = isObj(value.error) ? text(value.error, "message") ?? undefined : undefined;
      const output = value.output === undefined ? undefined : typeof value.output === "string" ? value.output : JSON.stringify(value.output, null, 2);
      return node ? { type, node, ok: value.ok === true, durationMs: count(value, "duration_ms") ?? 0, usage: usageOf(value.usage), error, errorMessage, output } : null;
    }
    case "mark": {
      const phase = PHASES.find((p) => p === value.phase);
      return node && phase ? { type, node, phase } : null;
    }
    case "run:end": {
      const error = isObj(value.error) ? text(value.error, "message") ?? text(value.error, "code") ?? undefined : undefined;
      return { type, ok: value.ok === true, exitCode: count(value, "exit_code") ?? 1, usage: usageOf(value.usage), error };
    }
    default:
      return null;
  }
}

export type StepState = {
  status: "running" | "ok" | "failed";
  /** Times this call site has run (a loop body runs many times). */
  runs: number;
  /** Duration of the last run. */
  durationMs?: number;
  /** Set while waiting to retry after a failed attempt. */
  retry?: { attempt: number; reason: string };
  error?: string;
  /** What went wrong, in words (only when the run streams content). */
  errorMessage?: string;
  /** What the call was asked, and what it answered (only when the run streams content). */
  prompt?: string;
  output?: string;
  usage?: Usage;
};

export type RunState = {
  status: "idle" | "running" | "done" | "failed" | "cancelled";
  dryRun: boolean;
  /** Per call site (`Flow:line:col`). */
  steps: Record<string, StepState>;
  /** Control-flow nodes the run went through, with the last thing each did. */
  marks: Record<string, "then" | "else" | "enter" | "iteration" | "exit">;
  /** The call site that started last and has not ended: where the camera follows. Null between steps. */
  active: string | null;
  /** The last call that started, kept after it ends so the details panel has something to show between steps. */
  lastActive: string | null;
  /** Number of iterations a loop or for has started, per node. */
  rounds: Record<string, number>;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
  /** Whether any step reported a price. A mock or estimated run has none. */
  priced: boolean;
  error?: string;
};

export const idleRun = (): RunState => ({
  status: "idle", dryRun: false, steps: {}, marks: {}, active: null, lastActive: null, rounds: {},
  usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 }, priced: false,
});

const add = (state: RunState, usage: Usage | null): Pick<RunState, "usage" | "priced"> =>
  usage
    ? {
        usage: {
          inputTokens: state.usage.inputTokens + usage.inputTokens,
          outputTokens: state.usage.outputTokens + usage.outputTokens,
          costUsd: state.usage.costUsd + (usage.costUsd ?? 0),
        },
        priced: state.priced || usage.costUsd !== null,
      }
    : { usage: state.usage, priced: state.priced };

/** Folds one event into the run state. Pure: returns a new state. */
export function reduceRun(state: RunState, event: RunEvent): RunState {
  switch (event.type) {
    case "run:start":
      return { ...idleRun(), status: "running", dryRun: event.dryRun };
    case "step:start": {
      const before = state.steps[event.node];
      return { ...state, active: event.node, lastActive: event.node, steps: { ...state.steps, [event.node]: { status: "running", runs: (before?.runs ?? 0) + 1, prompt: event.prompt } } };
    }
    case "step:retry": {
      const step = state.steps[event.node];
      return step ? { ...state, steps: { ...state.steps, [event.node]: { ...step, retry: { attempt: event.attempt, reason: event.reason } } } } : state;
    }
    case "step:end": {
      const step = state.steps[event.node] ?? { status: "running" as const, runs: 1 };
      const { retry: _retry, ...rest } = step;
      return {
        ...state,
        ...add(state, event.usage),
        active: state.active === event.node ? null : state.active,
        steps: { ...state.steps, [event.node]: { ...rest, status: event.ok ? "ok" : "failed", durationMs: event.durationMs, error: event.error, errorMessage: event.errorMessage, output: event.output, usage: event.usage ?? undefined } },
      };
    }
    case "mark":
      return {
        ...state,
        marks: { ...state.marks, [event.node]: event.phase },
        rounds: event.phase === "iteration" ? { ...state.rounds, [event.node]: (state.rounds[event.node] ?? 0) + 1 } : state.rounds,
      };
    case "run:stopped":
      return cancelRun(state);
    case "run:end":
      // The run's own total replaces the sum of the steps: it also counts calls that never reported.
      return {
        ...state,
        usage: event.usage ? { inputTokens: event.usage.inputTokens, outputTokens: event.usage.outputTokens, costUsd: event.usage.costUsd ?? state.usage.costUsd } : state.usage,
        priced: state.priced || event.usage?.costUsd != null,
        status: event.ok ? "done" : "failed",
        active: null,
        error: event.error,
      };
  }
}

/** Sam's message for a run that could not start, in words for someone who has not seen the command line. */
export function explainStartFailure(message: string): string {
  const needs = /Flow '([^']+)' expects (\d+) argument\(s\), got (\d+)/.exec(message);
  if (!needs) return message;
  const [, flow, expected, got] = needs;
  return Number(expected) > Number(got)
    ? `The flow ${flow} needs ${expected === "1" ? "an input" : `${expected} inputs`}. Type ${expected === "1" ? "it" : "them"} in the box next to Dry run and run it again.`
    : `The flow ${flow} takes no input, but one was given. Clear the box next to Dry run and run it again.`;
}

/** The user stopped the run: whatever was running stops being shown as running. */
export function cancelRun(state: RunState): RunState {
  const steps = Object.fromEntries(Object.entries(state.steps).map(([id, s]) => [id, s.status === "running" ? { ...s, status: "failed" as const, error: "cancelled" } : s]));
  return { ...state, status: "cancelled", active: null, steps };
}

export type NodeRun = {
  status?: "running" | "ok" | "failed";
  /** A short note for the card: how many times a call ran, or which round a loop is in. */
  note?: string;
};

/** What a card should show for the node with this plan id. Control-flow nodes are running between `enter` and `exit`. */
export function nodeRun(state: RunState, id: string): NodeRun {
  const step = state.steps[id];
  if (step) {
    const note = step.retry ? `retry ${step.retry.attempt}` : step.runs > 1 ? `×${step.runs}` : undefined;
    return { status: step.status, note };
  }
  const mark = state.marks[id];
  if (!mark) return {};
  const rounds = state.rounds[id];
  return { status: mark === "enter" || mark === "iteration" ? "running" : "ok", note: rounds ? `round ${rounds}` : undefined };
}
