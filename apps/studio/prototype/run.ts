// A pretend run: it walks the drawing with your text, lights the way and keeps what each step read and answered.
// Nothing is called: the answers are made up, shaped like the fields each step declares.

import { createSignal } from "solid-js";
import { bodyOf, conditionText, isJudge, memoryOf, type Flow, next, outputs, pretty, says, type Step } from "./model";
import { field, isYesNo, type Field } from "./schema";

export type Entry = { key: number; id: string; name: string; kind: Step["kind"]; turn?: string; state: "running" | "done"; read?: string; answer: { label: string; value: string }[]; note?: string };
export type Run = { on: boolean; asking: boolean; input: string; choices: Record<string, boolean | number>; entries: Entry[]; wires: string[]; live: string; cost: number; done: boolean; result: string; skipped: string[] };

export const SAMPLE = "Añadir un botón «Exportar» a la página de informes. Debe descargar un CSV con las columnas visibles.";
const idle = (): Run => ({ on: false, asking: false, input: SAMPLE, choices: {}, entries: [], wires: [], live: "", cost: 0, done: false, result: "", skipped: [] });
let state = idle();
const [signal, setSignal] = createSignal<Run>(state);
export const run = signal;
const put = (change: Partial<Run>) => { state = { ...state, ...change }; setSignal(state); };
let generation = 0;
export function stopRun(): void { generation++; state = { ...idle(), input: state.input, choices: state.choices }; setSignal(state); }
/** The text rehearsals start from. */
export const setInput = (input: string) => put({ input });
export const askRun = () => put({ ...idle(), input: state.input, choices: state.choices, asking: true });

const PROBLEMS = ["No dice qué pasa si no hay datos", "Falta el nombre del archivo"];
const STEPS = ["Crear el botón", "Generar el archivo", "Probar la descarga"];
/** A made-up answer that reads like the job the step was given. */
/** Made-up text that looks like what such a field would hold. */
const believable = (name: string): string =>
  /t[ií]tulo/i.test(name) ? "Falta el caso sin datos"
  : /lugar|archivo|ruta/i.test(name) ? "informes/exportar.ts"
  : /motivo|raz[oó]n|por ?que|detalle|descrip/i.test(name) ? "Sin datos, la descarga sale vacía"
  : /nombre/i.test(name) ? "Informe de ventas"
  : /fecha/i.test(name) ? "15 de enero"
  : `algo sobre ${name}`;
function sample(f: Field, yes: boolean, context: { input: string; read: string; round: number; loop: boolean; writes: boolean; changes: boolean }): unknown {
  const name = f.name.toLowerCase();
  if (f.list) {
    if (f.type === "string") return /problem|error|fallo/.test(f.name.toLowerCase()) ? (yes ? [] : PROBLEMS) : STEPS;
    return [sample({ ...f, list: false }, yes, context)];
  }
  if (f.type === "boolean") return yes;
  if (f.type === "choice") return f.options[0] ?? "una opción";
  if (f.type === "object") return Object.fromEntries(f.fields.map((x) => [x.name, x.type === "string" && !x.list ? believable(x.name) : sample(x, yes, context)]));
  if (f.type === "number") return /l[ií]nea|line/i.test(f.name) ? 42 : /hora|d[ií]a/i.test(f.name) ? 3 : 8;
  const ask = context.input.split(/(?<=[.!?])\s/)[0]!.replace(/[.!?]$/, "");
  if (/corrig|arregl/i.test(context.read)) return context.changes ? "Corregido: ahora avisa cuando no hay datos y el archivo lleva la fecha en el nombre." : "Propone avisar cuando no hay datos y poner la fecha en el nombre del archivo. No cambió ningún archivo.";
  if (/resum/i.test(name) || /resum/i.test(context.read)) return "Se hicieron las tres tareas: el botón, el archivo y la prueba de descarga.";
  const item = /haz esto:\s*(.+)/i.exec(context.read)?.[1];
  if (context.loop && !item) {
    // only an agent told to read what was left in the project can claim it fixed it
    if (context.round === 0) return `Primera versión de: ${ask}.`;
    return context.writes ? `Versión ${context.round + 1}: corrigió lo que apuntó el revisor.` : `Versión ${context.round + 1} de: ${ask}. No vio lo que dijo el revisor.`;
  }
  if (item) return context.changes ? `Listo: ${item.toLowerCase()}.` : `Propone cómo ${item.toLowerCase()}. No cambió ningún archivo.`;
  return context.changes ? `He preparado un primer cambio para: ${ask}.` : `Respuesta de ejemplo sobre: ${ask}.`;
}
/** Unless told otherwise, a yes/no answers whatever leads to a branch with something in it. */
export function defaultFor(flow: Flow, ref: string): boolean {
  const decision = Object.values(flow.steps).find((s) => s.kind === "if" && s.cond.ref === ref);
  return !decision || Boolean(next(flow, decision.id, "yes")) || !next(flow, decision.id, "no");
}
const flat = (v: unknown): string => (v && typeof v === "object" ? Object.entries(v).map(([k, x]) => `${k}: ${show(x)}`).join(", ") : String(v));
const show = (v: unknown): string => (Array.isArray(v) ? (v.length ? v.map((x) => `• ${flat(x)}`).join("\n") : "ninguno") : typeof v === "boolean" ? (v ? "sí" : "no") : flat(v));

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
      for (const f of fields) values[`${step.name}.${f.name}`] = sample(f, isYesNo(f) ? yesNo(`${step.name}.${f.name}`, round) : yes, { input, read: fill(step.prompt), round, loop: turn?.startsWith("Vuelta") ?? false, writes: memoryOf(flow, step.id) === "reads", changes: step.writes !== "" });
      const answer = fields.map((f) => ({ label: f.name, value: show(values[`${step.name}.${f.name}`]) }));
      if (!isJudge(step)) last = answer.length === 1 ? answer[0]!.value : answer.map((a) => (a.value.includes("\n") ? `${a.label}:\n${a.value}` : `${a.label}: ${a.value}`)).join("\n");
      put({ cost: state.cost + 0.04 });
      settle(key, { answer });
    } else if (step.kind === "check") {
      const key = log(step, { read: step.command });
      await wait(600);
      const ok = yesNo(`${step.name}.ok`, round);
      values[`${step.name}.ok`] = ok;
      settle(key, { answer: [{ label: "resultado", value: ok ? "pasó" : "falló" }] });
    } else if (step.kind === "if") {
      const key = log(step, { read: conditionText(step) });
      await wait(520);
      const c = step.cond;
      const v = values[c.ref];
      const natural = c.op === "false" ? !v : c.op === "==" ? show(v) === c.value : c.op === "!=" ? show(v) !== c.value : c.op === ">" ? Number(v) > Number(c.value) : c.op === "<" ? Number(v) < Number(c.value) : Boolean(v);
      // "Ver el otro camino" turns this decision over, whatever it compares
      const yes = choices[`flip:${step.id}`] ? !natural : natural;
      settle(key, { answer: [{ label: "camino", value: yes ? "sí" : "no" }], note: choices[`flip:${step.id}`] ? "lo forzaste para verlo" : c.op === "true" || c.op === "false" ? `porque ${says(c.ref, Boolean(v))}` : `porque ${pretty(c.ref)} es ${show(v)}` });
      return follow(step.id, yes ? "yes" : "no", round);
    } else if (step.kind === "each" || step.kind === "repeat") {
      const items = step.kind === "each" ? ((values[step.list] as string[] | undefined) ?? []) : Array.from({ length: step.rounds }, (_, i) => `vuelta ${i + 1}`);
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
        settle(key, { state: "running", note: `${i + 1} de ${items.length}` });
        turn = `${step.kind === "repeat" ? "Vuelta" : "Elemento"} ${i + 1}`;
        await follow(step.id, "body", i);
        turn = undefined;
        turns++;
        const work = state.entries.filter((e) => inside.has(e.name)).at(-1);
        latest = work ? (work.answer.length === 1 ? work.answer[0]!.value : work.answer.map((a) => `${a.label}: ${a.value}`).join("\n")) : "";
        if (latest) produced.push(latest);
        if (step.kind === "repeat" && values[step.cond.ref] === true) break;
      }
      const stopped = step.kind === "repeat" && values[step.cond.ref] === true;
      values[`${step.name}.resultados`] = produced;
      values[`${step.name}.resultado`] = latest;
      if (produced.length) last = step.kind === "each" ? show(produced) : latest;
      if (alive()) settle(key, { note: undefined, answer: [{ label: step.kind === "each" ? "elementos" : "vueltas", value: step.kind === "each" ? String(turns) : stopped ? `Salió bien en la vuelta ${turns}` : `No salió bien en ${turns} vueltas` }] });
    } else if (step.kind === "end") {
      const value = values[step.result];
      last = value === undefined ? last : show(value);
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

/** What a step would answer in a rehearsal, shown while it is being written. */
export type Row = { label: string; depth: number; value: string; options?: string[] };
/** An example answer, one row for each line of the shape and indented like it. */
export function preview(flow: Flow, id: string, input: string): Row[] {
  const step = flow.steps[id];
  if (!step || step.kind !== "agent" || !step.prompt.trim()) return [];
  const fields = step.fields.length > 0 ? step.fields : [field("respuesta", "string")];
  const context = { input, read: step.prompt.replace(/\{[^{}]+\}/g, ""), round: 0, loop: false, writes: false, changes: step.writes !== "" };
  const rows = (list: Field[], depth: number): Row[] =>
    list.flatMap((f): Row[] => {
      if (f.type === "object") return [{ label: f.name, depth, value: f.list ? "el primero de la lista:" : "" }, ...rows(f.fields, depth + 1)];
      const made = depth > 0 && f.type === "string" && !f.list ? believable(f.name) : sample(f, false, context);
      return [{ label: f.name, depth, value: show(made).replaceAll("\n", " "), options: f.type === "choice" && !f.list ? f.options : undefined }];
    });
  return rows(fields, 0);
}
