import { type Flow, type Kind, type Step } from "./types";

let serial = 0;

export const uid = () => `n${Date.now().toString(36)}${(serial++).toString(36)}`;

/** The outputs a card has, top to bottom. */
export const outputs = (kind: Kind): { id: string; label: string }[] =>
  kind === "if" ? [{ id: "yes", label: "Sí" }, { id: "no", label: "No" }]
  : kind === "each" ? [{ id: "body", label: "Dentro" }, { id: "next", label: "Después" }]
  : kind === "repeat" ? [{ id: "body", label: "Dentro" }, { id: "next", label: "Después" }]
  : kind === "end" ? [] : [{ id: "next", label: "" }];

export function freeName(flow: Flow, base: string): string {
  const taken = new Set(Object.values(flow.steps).map((s) => s.name));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return name;
}

export const next = (flow: Flow, from: string, out: string): string | undefined => flow.links.find((l) => l.from === from && l.out === out)?.to;

/** Every card that can be reached from `id` (not counting itself). */
export function after(flow: Flow, id: string, seen = new Set<string>()): Set<string> {
  for (const link of flow.links) if (link.from === id && !seen.has(link.to)) { seen.add(link.to); after(flow, link.to, seen); }
  return seen;
}

/** A line is allowed when it does not make a circle: going round is what "Repetir" is for, and it has a maximum. */
export const canConnect = (flow: Flow, from: string, to: string): boolean => from !== to && to !== "start" && !after(flow, to).has(from);

export function connect(flow: Flow, from: string, out: string, to: string): Flow {
  return { ...flow, links: [...flow.links.filter((l) => !(l.from === from && l.out === out)), { from, out, to }] };
}

export const patch = (flow: Flow, id: string, change: Partial<Step>): Flow => ({ ...flow, steps: { ...flow.steps, [id]: { ...flow.steps[id]!, ...change } } });

/** The steps a loop runs on every turn: what hangs from its body and is not what comes after it. */
export function bodyOf(flow: Flow, id: string): string[] {
  const first = next(flow, id, "body");
  if (!first) return [];
  const later = next(flow, id, "next");
  const rest = later ? new Set([later, ...after(flow, later)]) : new Set<string>();
  return [first, ...after(flow, first)].filter((step) => !rest.has(step) && step !== id);
}

export function renameItem(flow: Flow, id: string, item: string): Flow {
  const loop = flow.steps[id]!;
  const from = `{${loop.name}.${loop.item}}`, to = `{${loop.name}.${item}}`;
  return { ...flow, steps: Object.fromEntries(Object.entries(flow.steps).map(([key, s]) => [key, { ...s, item: key === id ? item : s.item, prompt: s.prompt.replaceAll(from, to) }])) };
}

/** Renaming a step keeps everything that reads it pointing at it. */
export function rename(flow: Flow, id: string, name: string): Flow {
  const old = flow.steps[id]!.name;
  if (old === name) return flow;
  const move = (text: string) => text.replaceAll(`{${old}.`, `{${name}.`);
  const ref = (r: string) => (r.startsWith(`${old}.`) ? `${name}.${r.slice(old.length + 1)}` : r);
  return { ...flow, steps: Object.fromEntries(Object.entries(flow.steps).map(([key, s]) => [key, { ...s, name: key === id ? name : s.name, prompt: move(s.prompt), list: ref(s.list), result: ref(s.result), cond: { ...s.cond, ref: ref(s.cond.ref) } }])) };
}
