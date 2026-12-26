import { type Flow, type Kind, type Link, type Step } from "./types";
import { tr } from "../i18n";

let serial = 0;

export const uid = () => `n${Date.now().toString(36)}${(serial++).toString(36)}`;

/** The outputs a card has, top to bottom. */
export const outputs = (kind: Kind): { id: string; label: string }[] =>
  kind === "if" ? [{ id: "yes", get label() { return tr("yes-up"); } }, { id: "no", get label() { return tr("no-up"); } }]
  : kind === "each" ? [{ id: "body", get label() { return tr("out-inside"); } }, { id: "next", get label() { return tr("out-after"); } }]
  : kind === "repeat" ? [{ id: "body", get label() { return tr("out-inside"); } }, { id: "next", get label() { return tr("out-after"); } }]
  : kind === "end" ? [] : [{ id: "next", label: "" }];

export function freeName(flow: Flow, base: string): string {
  const taken = new Set(Object.values(flow.steps).map((s) => s.name));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return name;
}

export const next = (flow: Flow, from: string, out: string): string | undefined => flow.links.find((l) => l.from === from && l.out === out)?.to;

/** What each step reaches depends only on the lines, and moving cards keeps the same array of lines: worked out once. */
const reach = new WeakMap<Link[], Map<string, Set<string>>>();
/** Every card that can be reached from `id` (not counting itself). The set is shared: do not change it. */
export function after(flow: Flow, id: string): ReadonlySet<string> {
  let known = reach.get(flow.links);
  if (!known) reach.set(flow.links, (known = new Map()));
  let found = known.get(id);
  if (!found) {
    found = new Set<string>();
    const queue = [id];
    for (let at = queue.pop(); at !== undefined; at = queue.pop()) for (const link of flow.links) if (link.from === at && !found.has(link.to)) { found.add(link.to); queue.push(link.to); }
    known.set(id, found);
  }
  return found;
}

/** A line is allowed when it does not make a circle: going round is what tr("kind-repeat") is for, and it has a maximum. */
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
  return { ...flow, steps: Object.fromEntries(Object.entries(flow.steps).map(([key, s]) => [key, { ...s, name: key === id ? name : s.name, prompt: move(s.prompt), list: ref(s.list), result: ref(s.result), cond: { ...s.cond, ref: ref(s.cond.ref) }, ...(s.api ? { api: { ...s.api, url: move(s.api.url), ...(s.api.body && "ref" in s.api.body ? { body: { ref: ref(s.api.body.ref) } } : {}) } } : {}) }])) };
}

/** Where the two sides of a decision meet again: what follows runs whichever way it went. */
export function meet(flow: Flow, id: string): string | undefined {
  const reached = (out: string) => { const to = next(flow, id, out); return to ? [to, ...after(flow, to)] : []; };
  const no = new Set(reached("no"));
  return reached("yes").find((step) => no.has(step));
}

/**
 * What has certainly run when each card does: the cards before it on its own line and on the lines around it.
 * Never what is inside another branch or inside a repetition already left. A repetition also gets the list
 * for its own condition, checked at the end of each turn.
 */
export function scopes(flow: Flow): ReadonlyMap<string, ReadonlySet<string>> {
  const seen = new Map<string, Set<string>>();
  const walk = (id: string | undefined, before: Set<string>, stop?: string): Set<string> => {
    let have = before;
    while (id && id !== stop) {
      const step = flow.steps[id]!;
      seen.set(id, new Set([...(seen.get(id) ?? []), ...have]));
      const inside = new Set([...have, id]);
      if (step.kind === "if") {
        const join: string | undefined = meet(flow, id) ?? stop;
        walk(next(flow, id, "yes"), inside, join);
        walk(next(flow, id, "no"), inside, join);
        have = inside;
        id = join;
        continue;
      }
      if (step.kind === "each" || step.kind === "repeat") {
        const atEnd = walk(next(flow, id, "body"), inside, stop);
        if (step.kind === "repeat") seen.set(`${id}:until`, atEnd);
      }
      have = inside;
      id = next(flow, id, "next");
    }
    return have;
  };
  walk("start", new Set());
  return seen;
}
