// A run of a `.sb`, read into the state of each step of its drawing. `sam` reports agents, commands and approvals by
// name; the other steps say nothing, so nothing is claimed about them.
import { readEvent } from "../events";
import { type Step } from "./translate";

export type State = "running" | "asking" | "done" | "failed" | "skipped";

export type StepRun = {
  state: State;
  /** Started and not ended: several at once in a parallel loop. */
  open: number;
  times: number;
  ms: number;
  cost: number | null;
  tokens: number;
  output?: unknown;
  error?: string;
};

export type Over = { ok: boolean; error: string; result?: unknown; cost: number | null; tokens: number };

export type Live = {
  steps: Record<string, StepRun>;
  asked: { id: number; step: string; message: string; data: string } | null;
  over: Over | null;
  /** What has been spent so far, from the steps that ended. */
  cost: number;
  /** Where the last step that started is in the file, to tell apart steps of the same name. */
  at: number;
  /** A rehearsal: `sam` answers approvals by itself and never says so. */
  dry: boolean;
};

const fresh = (): StepRun => ({ state: "running", open: 0, times: 0, ms: 0, cost: null, tokens: 0 });

/** `order` is every step of the flow as the file says them. */
export function begin(order: Step[], dry = false): Live {
  const start = order.find((s) => s.kind === "start");
  return { steps: start ? { [start.key]: { ...fresh(), state: "done", times: 1 } } : {}, asked: null, over: null, cost: 0, at: 0, dry };
}

/** What an event says beyond its name: how long it took, and where in the file it is (`flow:line:column`). */
const more = (line: string) => {
  const e = JSON.parse(line) as { duration_ms?: unknown; node?: unknown };
  return { ms: Number(e.duration_ms) || 0, spot: typeof e.node === "string" ? e.node.split(":").slice(-2).join(":") : "" };
};

/** Which step a name is about, when `sam` does not say where: the next one of that name, or the one that ran, again. */
function which(live: Live, order: Step[], name: string, kind: (s: Step) => boolean): Step | undefined {
  const named = order.map((s, i) => ({ s, i })).filter(({ s }) => s.name === name && kind(s));
  const running = named.find(({ s }) => live.steps[s.key]?.open);
  return (running ?? named.find(({ s, i }) => i >= live.at && !live.steps[s.key]) ?? named.filter(({ i }) => i <= live.at).at(-1) ?? named[0])?.s;
}

export function read(live: Live, order: Step[], line: string): Live {
  const event = readEvent(line);
  if (!event) return live;
  if (event.type === "step:start") {
    const { spot } = more(line);
    const step = order.find((s) => spot && s.spot === spot && s.name === event.name) ?? which(live, order, event.name, (s) => s.kind === "agent" || s.kind === "check");
    if (!step) return live;
    const before = live.steps[step.key] ?? fresh();
    return { ...live, at: order.indexOf(step), steps: { ...live.steps, [step.key]: { ...before, state: "running", open: before.open + 1 } } };
  }
  if (event.type === "step:end") {
    const { spot, ms } = more(line);
    const going = order.filter((s) => s.name === event.name && live.steps[s.key]?.open);
    const step = going.find((s) => s.spot === spot) ?? going[0];
    if (!step) return live;
    const before = live.steps[step.key]!;
    const open = before.open - 1;
    const failed = !event.ok || before.state === "failed";
    const after: StepRun = {
      ...before, open, times: before.times + 1, ms: before.ms + ms, tokens: before.tokens + (event.tokens ?? 0),
      cost: event.cost === null ? before.cost : (before.cost ?? 0) + event.cost,
      state: open ? "running" : failed ? "failed" : "done",
      output: event.output, ...(event.error ? { error: event.error } : {}),
    };
    return { ...live, cost: live.cost + (event.cost ?? 0), steps: { ...live.steps, [step.key]: after } };
  }
  if (event.type === "approval:request") {
    const step = which(live, order, event.message, (s) => s.kind === "approve") ?? order.find((s) => s.kind === "approve" && !live.steps[s.key]);
    return { ...live, asked: { id: event.id, step: step?.key ?? "", message: event.message, data: event.data }, ...(step ? { at: order.indexOf(step), steps: { ...live.steps, [step.key]: { ...fresh(), state: "asking" } } } : {}) };
  }
  if (event.type === "run:end") return end(live, order, { ok: event.ok, error: event.error, result: event.result, cost: event.cost, tokens: event.tokens ?? 0 });
  return live;
}

export function answered(live: Live, approved: boolean): Live {
  const asked = live.asked;
  if (!asked) return live;
  const step = live.steps[asked.step];
  return { ...live, asked: null, steps: step ? { ...live.steps, [asked.step]: { ...step, state: approved ? "done" : "failed", times: 1 } } : live.steps };
}

/** The run is over: what was still going did not finish, and after a good one what never started was skipped. */
export function end(live: Live, order: Step[], over: Over): Live {
  const steps = { ...live.steps };
  for (const s of order) {
    const run = steps[s.key];
    if (run && (run.state === "running" || run.state === "asking")) steps[s.key] = { ...run, open: 0, state: "failed" };
    else if (!run && over.ok && (s.kind === "agent" || s.kind === "check" || (s.kind === "approve" && !live.dry))) steps[s.key] = { ...fresh(), state: "skipped" };
    else if (!run && over.ok && s.kind === "end") steps[s.key] = { ...fresh(), state: "done", times: 1 };
  }
  return { ...live, asked: null, over, steps };
}

/** What a folded group shows: the worst that is happening inside it. */
export function worst(states: (State | undefined)[]): State | undefined {
  return (["failed", "asking", "running", "done", "skipped"] as const).find((s) => states.includes(s));
}
