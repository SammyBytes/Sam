import { GAP_X, W, isLoop, makeRoom } from "./geometry";
import { after, bodyOf, connect, next, outputs, patch } from "./graph";
import { type Flow, type Step } from "./types";

/** Adds a card; after `from` it is connected, and whatever followed there follows the new card, moved along to make room. */
export function add(flow: Flow, step: Step, from?: { id: string; out: string }): Flow {
  let out: Flow = { ...flow, steps: { ...flow.steps, [step.id]: step } };
  if (!from) return out;
  const old = next(flow, from.id, from.out);
  out = connect(out, from.id, from.out, step.id);
  const first = outputs(step.kind)[isLoop(step.kind) ? 1 : 0];
  if (old && first) {
    out = connect(out, step.id, first.id, old);
    const push = step.x + W + GAP_X - out.steps[old]!.x;
    if (push > 0) for (const id of [old, ...after(out, old)]) out = patch(out, id, { x: out.steps[id]!.x + push });
  }
  return makeRoom(out);
}

/**
 * Takes a step out. A loop goes with what it repeats and what was after it is joined to what was before. For a
 * decision, `keep` says which side stays; the cards only reachable through the other one go too.
 */
export function remove(flow: Flow, id: string, keep?: "yes" | "no" | "none"): Flow {
  if (id === "start") return flow;
  const kind = flow.steps[id]!.kind;
  const gone = new Set([id]);
  let onward: string | undefined;
  if (isLoop(kind)) {
    for (const other of bodyOf(flow, id)) gone.add(other);
    onward = next(flow, id, "next");
  } else if (kind === "if" && keep) {
    onward = keep === "none" ? undefined : next(flow, id, keep);
    const stays = onward ? new Set([onward, ...after(flow, onward)]) : new Set<string>();
    for (const other of after(flow, id)) if (!stays.has(other)) gone.add(other);
  } else {
    const on = flow.links.filter((l) => l.from === id);
    onward = on.length === 1 ? on[0]!.to : undefined;
  }
  const into = flow.links.filter((l) => l.to === id);
  const steps = Object.fromEntries(Object.entries(flow.steps).filter(([key]) => !gone.has(key)));
  let out: Flow = { ...flow, steps, links: flow.links.filter((l) => !gone.has(l.from) && !gone.has(l.to)) };
  if (onward && !gone.has(onward)) for (const l of into) out = connect(out, l.from, l.out, onward);
  return out;
}
