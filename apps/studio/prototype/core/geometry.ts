import { after, bodyOf, next, outputs, patch } from "./graph";
import { type Flow, type Kind } from "./types";

export const W = 232;

export const H = 112;

export const GAP_X = 72;

/** A loop is a box around what it repeats: its title above, a margin left and room on the right for the inner "+". */
export const LOOP = { head: 80, pad: 24, tail: 128 };

/** The slot on the right where the step editor and the rehearsal live. */
export const SIDE = 408;

export type Rect = { x: number; y: number; w: number; h: number };

export const isLoop = (kind: Kind): boolean => kind === "each" || kind === "repeat";

/** The space a step takes. `at` says where each card is (where it is drawn, or where it belongs). */
export function rect(flow: Flow, id: string, at: (id: string) => { x: number; y: number } = (i) => flow.steps[i]!): Rect {
  const s = flow.steps[id]!;
  const p = at(id);
  if (!isLoop(s.kind)) return { x: p.x, y: p.y, w: W, h: H };
  let left = p.x, top = p.y - LOOP.head, right = p.x + W + LOOP.pad * 2, bottom = p.y + H + LOOP.pad + 26;
  for (const other of bodyOf(flow, id)) {
    const r = rect(flow, other, at);
    left = Math.min(left, r.x - LOOP.pad);
    top = Math.min(top, r.y - LOOP.head);
    right = Math.max(right, r.x + r.w + LOOP.tail);
    bottom = Math.max(bottom, r.y + r.h + LOOP.pad + 26);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** After a loop grows, what comes after it moves along so the box never covers it. */
export function makeRoom(flow: Flow): Flow {
  let out = flow;
  const loops = Object.values(flow.steps).filter((s) => isLoop(s.kind)).sort((a, b) => bodyOf(flow, a.id).length - bodyOf(flow, b.id).length);
  for (const loop of loops) {
    const then = next(out, loop.id, "next");
    if (!then) continue;
    const r = rect(out, loop.id);
    const push = r.x + r.w + GAP_X - out.steps[then]!.x;
    if (push > 0) for (const id of [then, ...after(out, then)]) out = patch(out, id, { x: out.steps[id]!.x + push });
  }
  return out;
}

export const outY = (kind: Kind, out: string): number => {
  const all = outputs(kind);
  return all.length < 2 ? H / 2 : out === all[0]!.id ? H * 0.3 : H * 0.72;
};

/** The place for a card added from an output: to the right, below any card already there. */
export function placeAfter(flow: Flow, id: string, out: string): { x: number; y: number } {
  const from = flow.steps[id]!;
  if (isLoop(from.kind) && out === "body") return { x: from.x + LOOP.pad, y: from.y };
  const box = rect(flow, id);
  const x = box.x + box.w + GAP_X;
  let y = from.y + (from.kind === "if" ? (out === "yes" ? -76 : 76) : 0);
  if (next(flow, id, out)) return { x, y };
  const busy = (at: number) => Object.values(flow.steps).some((s) => Math.abs(s.x - x) < W && Math.abs(s.y - at) < H + 24);
  while (busy(y)) y += H + 40;
  return { x, y };
}

/** Lays the flow out from left to right; used by "Ordenar". */
export function tidy(flow: Flow): Flow {
  let out = flow;
  const seen = new Set<string>();
  const lay = (id: string | undefined, x: number, y: number) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out = patch(out, id, { x, y });
    const s = out.steps[id]!;
    if (isLoop(s.kind)) {
      lay(next(out, id, "body"), x + LOOP.pad, y);
      const r = rect(out, id);
      lay(next(out, id, "next"), r.x + r.w + GAP_X, y);
    } else if (s.kind === "if") {
      lay(next(out, id, "yes"), x + W + GAP_X, y - 76);
      lay(next(out, id, "no"), x + W + GAP_X, y + 76);
    } else lay(next(out, id, "next"), x + W + GAP_X, y);
  };
  lay("start", 0, 0);
  return out;
}
