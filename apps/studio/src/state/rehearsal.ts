import { resultsOf } from "../core/results";
import { createSignal } from "solid-js";
import { conditionText, isJudge, pretty, says } from "../core/data";
import { bodyOf, next, outputs } from "../core/graph";
import { memoryOf } from "../core/rules";
import { SAMPLE, defaultFor, sample, show } from "../core/samples";
import { field, isYesNo } from "../core/schema";
import { type Flow, type Step } from "../core/types";
import { tr } from "../i18n";

export type Entry = { key: number; id: string; name: string; kind: Step["kind"]; turn?: string; state: "running" | "done"; read?: string; answer: { label: string; value: string }[]; note?: string; tokens?: number };

export type Run = { on: boolean; asking: boolean; input: string; choices: Record<string, boolean | number>; entries: Entry[]; wires: string[]; live: string; cost: number; tokens?: number; notes?: string[]; done: boolean; result: string; skipped: string[];
  /** A run with real agents: nothing is made up, and it can fail. */
  real?: boolean; error?: string;
  /** Cards a real run went through without their saying so. */
  passed?: string[] };

const idle = (): Run => ({ on: false, asking: false, input: SAMPLE, choices: {}, entries: [], wires: [], live: "", cost: 0, done: false, result: "", skipped: [] });

let state = idle();

const [signal, setSignal] = createSignal<Run>(state);

export const run = signal;

export const put = (change: Partial<Run>) => { state = { ...state, ...change }; setSignal(state); };

let generation = 0;

/** What a made-up text answer says instead of the usual one, so a lesson's dry run answers what was asked. */
type Made = { name: string; type: string; list: boolean };
let standIn: string | ((step: string, field: Made) => unknown) | undefined;
export const setStandIn = (text?: typeof standIn) => { standIn = text; };

let stopReal: (() => void) | undefined;

/** Called by a real run so that leaving it also stops the agents. */
export const onStop = (stop: (() => void) | undefined) => { stopReal = stop; };

export const now_ = () => state;

export function stopRun(): void { stopReal?.(); stopReal = undefined; generation++; state = { ...idle(), input: state.input, choices: state.choices }; setSignal(state); }

/** The text rehearsals start from. */
export const setInput = (input: string) => put({ input });

export const askRun = () => put({ ...idle(), input: state.input, choices: state.choices, asking: true });

export async function startRun(flow: Flow, input: string, choices: Record<string, boolean | number> = {}): Promise<void> {
  const mine = ++generation;
  const alive = () => mine === generation;
  const values: Record<string, unknown> = { [`Entrada.${flow.steps.start!.fields[0]?.name ?? "texto"}`]: input };
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  let serial = 0;
  let turn: string | undefined;
  let last = input;
  put({ ...idle(), on: true, input, choices });
  // For a "repeat": the answer that stops it says no until the round the person chose.
  const stopAt: Record<string, number> = {};
  for (const loop of Object.values(flow.steps)) if (loop.kind === "repeat" && loop.cond.ref) stopAt[loop.cond.ref] = Number(choices[`${loop.name}.round`] ?? 2);
  const yesNo = (ref: string, round: number) => (stopAt[ref] !== undefined ? round + 1 >= stopAt[ref]! : Boolean(choices[ref] ?? defaultFor(flow, ref)));
  const log = (step: Step, extra: Partial<Entry> = {}): number => {
    const key = ++serial;
    put({ entries: [...state.entries, { key, id: step.id, name: step.name, kind: step.kind, turn, state: "running", answer: [], ...extra }] });
    return key;
  };
  const settle = (key: number, extra: Partial<Entry>) => put({ entries: state.entries.map((e) => (e.key === key ? { ...e, state: "done", ...extra } : e)) });
  const fill = (text: string): string => text.replace(/\{([^{}]+\.[^{}]+)\}/g, (_, r: string) => (values[r] === undefined ? pretty(r) : show(values[r])));
  const visit = async (step: Step, round: number): Promise<void> => {
    if (!alive()) return;
    const on = outputs(step.kind).find((o) => o.id === "next");
    if (step.kind === "agent") {
      const key = log(step, { read: fill(step.prompt) });
      await wait(950);
      if (!alive()) return;
      const fields = step.fields.length ? step.fields : [field("respuesta", "string")];
      const yes = fields.filter(isYesNo).every((f) => yesNo(`${step.name}.${f.name}`, round));
      for (const f of fields) {
        const said = typeof standIn === "function" ? standIn(step.id, f) : f.type === "string" && !f.list ? standIn : undefined;
        values[`${step.name}.${f.name}`] = said !== undefined ? said : sample(f, isYesNo(f) ? yesNo(`${step.name}.${f.name}`, round) : yes, { input, read: fill(step.prompt), round, loop: turn?.startsWith("Vuelta") ?? false, writes: memoryOf(flow, step.id) === "reads", changes: step.writes !== "" });
      }
      const answer = fields.map((f) => ({ label: f.name, value: show(values[`${step.name}.${f.name}`]) }));
      if (!isJudge(step)) last = answer.length === 1 ? answer[0]!.value : answer.map((a) => (a.value.includes("\n") ? `${a.label}:\n${a.value}` : `${a.label}: ${a.value}`)).join("\n");
      put({ cost: state.cost + 0.04 });
      settle(key, { answer });
    } else if (step.kind === "check") {
      const key = log(step, { read: step.command });
      await wait(600);
      const ok = yesNo(`${step.name}.ok`, round);
      values[`${step.name}.ok`] = ok;
      settle(key, { answer: [{ label: tr("field-result"), value: ok ? tr("passed") : tr("failed") }] });
    } else if (step.kind === "approve") {
      // a rehearsal says yes: what is being tried is the rest of the flow
      const key = log(step, { read: step.prompt });
      await wait(520);
      settle(key, { answer: [{ label: tr("your-answer"), value: tr("yes") }] });
    } else if (step.kind === "if") {
      const key = log(step, { read: conditionText(step) });
      await wait(520);
      const c = step.cond;
      const v = values[c.ref];
      const natural = c.op === "false" ? !v : c.op === "==" ? show(v) === c.value : c.op === "!=" ? show(v) !== c.value : c.op === ">" ? Number(v) > Number(c.value) : c.op === "<" ? Number(v) < Number(c.value) : Boolean(v);
      // tr("see-other-way") turns this decision over, whatever it compares
      const yes = choices[`flip:${step.id}`] ? !natural : natural;
      settle(key, { answer: [{ label: tr("camino"), value: yes ? tr("yes") : tr("no") }], note: choices[`flip:${step.id}`] ? tr("forced") : c.op === "true" || c.op === "false" ? tr("because", { what: says(c.ref, Boolean(v)) }) : tr("because-is", { what: pretty(c.ref), value: show(v) }) });
      return follow(step.id, yes ? "yes" : "no", round);
    } else if (step.kind === "each" || step.kind === "repeat") {
      const items = step.kind === "each" ? ((values[step.list] as string[] | undefined) ?? []) : Array.from({ length: step.rounds }, (_, i) => tr("round-n", { n: i + 1 }));
      const key = log(step);
      let turns = 0;
      const produced: string[] = [];
      let latest = "";
      const agents = bodyOf(flow, step.id).map((id) => flow.steps[id]!).filter((s) => s.kind === "agent");
      const makers = agents.filter((s) => !isJudge(s));
      const inside = new Set((makers.length ? makers : agents).map((s) => s.name));
      for (const [i, item] of items.entries()) {
        if (!alive()) return;
        values[`${step.name}.${step.item}`] = item;
        settle(key, { state: "running", note: tr("n-of", { n: i + 1, total: items.length }) });
        turn = tr(step.kind === "repeat" ? "turn-round" : "turn-item", { n: i + 1 });
        await follow(step.id, "body", i);
        turn = undefined;
        turns++;
        const work = state.entries.filter((e) => inside.has(e.name)).at(-1);
        latest = work ? (work.answer.length === 1 ? work.answer[0]!.value : work.answer.map((a) => `${a.label}: ${a.value}`).join("\n")) : "";
        if (latest) produced.push(latest);
        if (step.kind === "repeat" && values[step.cond.ref] === true) break;
      }
      const stopped = step.kind === "repeat" && values[step.cond.ref] === true;
      values[`${step.name}.${tr("field-results")}`] = produced;
      values[`${step.name}.${tr("field-result")}`] = latest;
      if (produced.length) last = step.kind === "each" ? show(produced) : latest;
      if (alive()) settle(key, { note: undefined, answer: [{ label: step.kind === "each" ? tr("elements") : tr("rounds"), value: step.kind === "each" ? String(turns) : stopped ? tr("good-at", { n: turns }) : tr("never-good", { n: turns }) }] });
    } else if (step.kind === "end") {
      const given = resultsOf(step.result).filter((r) => values[r] !== undefined);
      if (given.length) last = resultsOf(step.result).length < 2 ? show(values[given[0]!]) : given.map((r) => `## ${pretty(r)}\n${show(values[r])}`).join("\n\n");
      settle(log(step), { answer: [{ label: "entrega", value: last }] });
      put({ result: last });
    }
    if (on) await follow(step.id, "next", round);
  };
  const follow = async (from: string, out: string, round: number): Promise<void> => {
    const to = next(flow, from, out);
    if (!to || !alive()) return;
    put({ live: `${from}:${out}`, wires: [...state.wires, `${from}:${out}`] });
    await wait(400);
    if (alive()) await visit(flow.steps[to]!, round);
  };
  await follow("start", "next", 0);
  if (alive()) put({ done: true, live: "", result: state.result || last });
}
