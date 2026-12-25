// A real run: turns `sam`'s events into the same log a rehearsal fills.
import { createSignal } from "solid-js";
import { pretty } from "../core/data";
import { readEvent, type RunEvent, shortTokens } from "../core/events";
import { show } from "../core/samples";
import { cardsByBlock, keysNeeded, question, toSb } from "../core/sb";
import { type Flow } from "../core/types";
import { watch } from "./branches";
import { disk, flowName } from "./disk";
import { readPast, type Past } from "../core/past";
import { now_ as current, onStop, put, stopRun, type Entry } from "./rehearsal";
import { lookForGit, runner } from "./runner";
import { tr } from "../i18n";

const answerOf = (output: unknown): { label: string; value: string }[] => {
  if (output === undefined || output === null) return [];
  if (typeof output === "object" && !Array.isArray(output)) return Object.entries(output).map(([label, value]) => ({ label, value: show(value) }));
  return [{ label: "respuesta", value: show(output) }];
};

/** A question of the running flow, waiting for the person. */
export type Question = { message: string; data: string; answer: (approved: boolean) => void };
export const [asked, setAsked] = createSignal<Question | null>(null);

/** How each event changes the log. Kept apart from the run itself so it can be tested with plain lines. */
export function follow(flow: Flow) {
  const cards = cardsByBlock(flow);
  let serial = 0;
  // a stand-in goes by the card it stands in for
  const called = (block: string): string => {
    const name = flow.steps[cards[block] ?? ""]?.name ?? block;
    return block.endsWith("_backup") ? tr("stand-in-of", { who: name }) : name;
  };
  return (event: RunEvent, log: { entries: Entry[]; wires: string[]; cost: number; tokens?: number; notes?: string[] }) => {
    if (event.type === "notice") {
      const what = { used: shortTokens(event.used), limit: shortTokens(event.limit) };
      const line = event.agent ? tr(`notice-${event.kind}`, { ...what, who: called(event.agent), to: event.to ? called(event.to) : "" }) : tr(`notice-run-${event.kind}`, what);
      return { notes: [...(log.notes ?? []), line] };
    }
    if (event.type === "run:end") {
      // a failed flow hands back the failed step: that is the error, not a result
      const failed = !event.ok;
      const why = event.error || (event.result as { error?: { message?: string } } | undefined)?.error?.message;
      return { done: true, live: "", result: failed || event.result === undefined ? "" : show(event.result), error: failed ? why || tr("flow-failed") : undefined, cost: event.cost ?? log.cost, tokens: event.tokens || log.tokens };
    }
    if (event.type === "approval:request") return {};
    const step = flow.steps[cards[event.name] ?? ""];
    if (!step) return {};
    if (event.type === "step:start") {
      const into = flow.links.filter((l) => l.to === step.id).map((l) => `${l.from}:${l.out}`);
      const entry: Entry = { key: ++serial, id: step.id, name: step.name, kind: step.kind, state: "running", read: event.prompt || pretty(step.prompt), answer: [] };
      return { entries: [...log.entries, entry], wires: [...log.wires, ...into], live: into[0] ?? "" };
    }
    const last = log.entries.findLastIndex((e) => e.id === step.id && e.state === "running");
    if (last < 0) return {};
    const change: Partial<Entry> =
      event.type === "step:retry"
        ? { note: tr("retrying", { why: event.reason }) }
        : { state: "done", note: undefined, answer: step.kind === "check" ? [{ label: tr("field-result"), value: event.ok ? tr("passed") : tr("failed") }] : event.ok ? answerOf(event.output) : [{ label: "error", value: event.error || tr("failed") }] };
    return { entries: log.entries.map((e, i) => (i === last ? { ...e, ...change, ...(event.type === "step:end" && event.tokens ? { tokens: (e.tokens ?? 0) + event.tokens } : {}) } : e)), ...(event.type === "step:end" && event.cost ? { cost: log.cost + event.cost } : {}), ...(event.type === "step:end" && event.tokens ? { tokens: (log.tokens ?? 0) + event.tokens } : {}) };
  };
}

/** The confirmation before spending anything. */
export const [confirming, setConfirming] = createSignal(false);

let cut: (() => void) | undefined;

/** Stops the agents and leaves what they did on screen. */
export function halt(): void {
  setAsked(null);
  cut?.();
  put({ done: true, live: "", error: tr("run-stopped") });
}

/** The past runs of this flow, newest first; `null` while the list is closed. */
export const [history, setHistory] = createSignal<Past[] | null>(null);

export async function showHistory(folder: string): Promise<void> {
  const records = (await disk()?.runs(folder, flowName)) ?? [];
  setHistory(records.map(readPast).filter((p): p is Past => !!p));
}

export async function execute(folder: string, flow: Flow, input: string, tokenLimit?: number, onTokenLimit?: "warn"): Promise<void> {
  const real = runner();
  if (!real) return;
  stopRun();
  put({ on: true, asking: false, real: true, input, done: false, entries: [], wires: [], cost: 0, tokens: 0, result: "", notes: [], error: undefined });
  const apply = follow(flow);
  // only a flow that changes files has branches to follow
  const rest = Object.values(flow.steps).some((s) => s.kind === "agent" && s.writes) ? watch(folder) : undefined;
  let stopped = false;
  // what happened, apart from what is on screen: closing the panel must not lose it
  let log = current();
  const say = (change: Partial<typeof log>) => { log = { ...log, ...change }; if (!stopped) put(change); };
  const run = real.start(folder, { name: flowName, flow: JSON.stringify(flow, null, 2), sb: toSb(flow, { git: await lookForGit(folder) }), input, needed: keysNeeded(flow), tokenLimit, onTokenLimit }, (line) => {
    const event = readEvent(line);
    if (!event || stopped) return;
    if (event.type !== "approval:request") return say(apply(event, log));
    const card = Object.values(flow.steps).find((s) => s.kind === "approve" && question(s.prompt) === event.message);
    const key = -event.id;
    if (card) say({ entries: [...log.entries, { key, id: card.id, name: card.name, kind: card.kind, state: "running", read: event.message, answer: [] }] });
    setAsked({ message: event.message, data: event.data, answer: (approved) => {
      setAsked(null);
      run.answer(event.id, approved);
      say({ entries: log.entries.map((e) => (e.key === key ? { ...e, state: "done", answer: [{ label: tr("your-answer"), value: approved ? tr("yes") : tr("no") }] } : e)) });
    } });
  });
  cut = () => { log = { ...log, error: tr("run-stopped") }; stopped = true; run.stop(); };
  onStop(cut);
  try {
    await run.done;
    if (!stopped && !log.done) say({ done: true, live: "", error: tr("run-cut") });
  } catch (error) {
    if (!stopped) say({ done: true, live: "", error: String(error) });
  } finally {
    setAsked(null);
    rest?.();
    const past: Past = { at: Date.now(), input, result: log.result, error: log.error, cost: log.cost, tokens: log.tokens, notes: log.notes, entries: log.entries };
    disk()?.keepRun(folder, flowName, past.at, JSON.stringify(past));
  }
}
