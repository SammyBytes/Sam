// Where each step goes. Rows read one way, then back the other, so a long flow fits a screen; steps that are only
// sometimes run, one after another, share a numbered frame; a branch has a lane for each side. Pure: no screen here.
import { type Item, type Step } from "./translate";

/** The room a step takes and the part of it that is drawn solid: from `inset` to `w - inset`, `box` tall. */
export type Shape = { w: number; h: number; inset: number; box: number; /** Where wires meet its sides. */ port: number; /** Its name goes under the drawn part. */ named: boolean };
/** A square with its name under it, or a card with what the step is told. */
export const SHAPES = {
  compact: { w: 128, h: 96, inset: 32, box: 64, port: 32, named: true },
  detailed: { w: 232, h: 112, inset: 0, box: 112, port: 56, named: false },
} satisfies Record<string, Shape>;
export type Cards = keyof typeof SHAPES;
const GAP = 40, ROW = 56, HEAD = 44, PAD = 16, PER_ROW = 5, LANE = 72, SEQUENCE = 4;

export type Point = [number, number];
export type FrameKind = "each" | "parallel" | "repeat" | "sequence" | "branch";
export type Placed = { step: Step; x: number; y: number; order?: number };
export type Frame = { id: string; kind: FrameKind; x: number; y: number; w: number; h: number; over?: string; at?: string; when?: string; count?: number };
export type Label = { x: number; y: number; yes: boolean };
/** `from` and `to` are the steps it joins; the wires that split and join a branch have none. */
export type Wire = { from?: string; to?: string; points: Point[] };
export type Drawing = { shape: Shape; width: number; height: number; nodes: Placed[]; frames: Frame[]; wires: Wire[]; labels: Label[] };

/** Where a wire reaches a part of the drawing or leaves it: at its first step and at its last one, wherever those are. */
type End = { x: number; y: number; step?: string };
type Box = { w: number; h: number; in: End; out: End; nodes: Placed[]; frames: Frame[]; wires: Wire[]; labels: Label[] };

const empty = (w: number, h: number, port: number, inX = 0, outX = w): Box => ({ w, h, in: { x: inX, y: port }, out: { x: outX, y: port }, nodes: [], frames: [], wires: [], labels: [] });

function put(into: Box, box: Box, dx: number, dy: number): void {
  for (const n of box.nodes) into.nodes.push({ ...n, x: n.x + dx, y: n.y + dy });
  for (const f of box.frames) into.frames.push({ ...f, x: f.x + dx, y: f.y + dy });
  for (const l of box.labels) into.labels.push({ ...l, x: l.x + dx, y: l.y + dy });
  for (const w of box.wires) into.wires.push({ ...w, points: w.points.map(([x, y]) => [x + dx, y + dy]) });
}

const moved = (e: End, dx: number, dy: number): End => ({ ...e, x: e.x + dx, y: e.y + dy });
const at = (e: End): Point => [e.x, e.y];
const join = (from: End, to: End, points: Point[]): Wire => ({ ...(from.step && to.step ? { from: from.step, to: to.step } : {}), points });

/** The same box read from right to left: for the rows that go back. */
const mirror = (shape: Shape, b: Box): Box => ({
  w: b.w, h: b.h, in: { ...b.in, x: b.w - b.in.x }, out: { ...b.out, x: b.w - b.out.x },
  nodes: b.nodes.map((n) => ({ ...n, x: b.w - n.x - shape.w })),
  frames: b.frames.map((f) => ({ ...f, x: b.w - f.x - f.w })),
  labels: b.labels.map((l) => ({ ...l, x: b.w - l.x })),
  wires: b.wires.map((w) => ({ ...w, points: w.points.map(([x, y]) => [b.w - x, y]) })),
});

function cell(shape: Shape, step: Step, order?: number): Box {
  const box = empty(shape.w, shape.h, shape.port, shape.inset, shape.w - shape.inset);
  box.in.step = box.out.step = step.key;
  box.nodes.push({ step, x: 0, y: 0, ...(order ? { order } : {}) });
  return box;
}

/** Side by side, each one level with where the one before it ends, so the wire between them is straight. */
function row(boxes: Box[]): Box {
  const tops: number[] = [];
  let level = 0;
  boxes.forEach((b, i) => {
    tops.push(i ? level - b.in.y : 0);
    level = tops[i]! + b.out.y;
  });
  const top = Math.min(0, ...tops);
  const out = empty(0, 0, 0);
  let x = 0;
  let from: End | null = null;
  boxes.forEach((b, i) => {
    const y = tops[i]! - top;
    put(out, b, x, y);
    const enter = moved(b.in, x, y);
    if (from) out.wires.push(join(from, enter, [at(from), at(enter)]));
    else out.in = enter;
    from = moved(b.out, x, y);
    out.h = Math.max(out.h, y + b.h);
    out.w = x + b.w;
    x += b.w + GAP;
  });
  if (from) out.out = from;
  return out;
}

/** Steps that run one after another, numbered, five to a line; the wire back to the start of the next line is drawn. */
function sequence(shape: Shape, steps: Step[]): Box {
  const lines: Box[] = [];
  for (let from = 0; from < steps.length; from += PER_ROW) lines.push(row(steps.slice(from, from + PER_ROW).map((s, i) => cell(shape, s, from + i + 1))));
  const width = Math.max(...lines.map((l) => l.w));
  const out = empty(width + PAD * 4, 0, 0);
  let y = HEAD + PAD;
  let last: End | null = null;
  let turn = 0;
  for (const line of lines) {
    put(out, line, PAD * 2, y);
    const first = moved(line.in, PAD * 2, y);
    // the turn goes down past the titles of the line it leaves
    if (last) out.wires.push(join(last, first, [at(last), [turn, last.y], [turn, y - ROW / 2 + PAD / 2], [PAD, y - ROW / 2 + PAD / 2], [PAD, first.y], at(first)]));
    else out.in = first;
    last = moved(line.out, PAD * 2, y);
    turn = PAD * 2 + line.w + PAD / 2;
    y += line.h + ROW - PAD;
  }
  out.out = last!;
  out.h = y - ROW + PAD * 2;
  out.frames.unshift({ id: `sequence:${steps[0]!.key}`, kind: "sequence", x: 0, y: 0, w: out.w, h: out.h, count: steps.length });
  return out;
}

/** A frame with its title around what it repeats. */
function framed(inner: Box, frame: Omit<Frame, "x" | "y" | "w" | "h">): Box {
  const w = Math.max(inner.w + PAD * 2, 288);
  const out = empty(w, inner.h + HEAD + PAD, 0);
  const x = (w - inner.w) / 2;
  put(out, inner, x, HEAD);
  out.in = moved(inner.in, x, HEAD);
  out.out = moved(inner.out, x, HEAD);
  out.frames.unshift({ ...frame, x: 0, y: 0, w: out.w, h: out.h });
  return out;
}

/** Yes on top, no below; both leave from one wire and come back to one. */
function branch(shape: Shape, item: Extract<Item, { type: "branch" }>): Box {
  // a side with nothing to run is still a way through
  const lanes = [item.yes, item.no].map((items) => (items.length ? row(boxesOf(shape, items)) : empty(shape.w, shape.port * 2, shape.port, shape.w / 2, shape.w / 2)));
  const width = Math.max(...lanes.map((l) => l.w));
  const port = HEAD + lanes[0]!.in.y;
  const out = empty(width + LANE * 2, 0, port);
  let y = HEAD;
  lanes.forEach((lane, i) => {
    const enter = moved(lane.in, LANE, y), leave = moved(lane.out, LANE, y);
    put(out, lane, LANE, y);
    out.wires.push({ points: [[0, port], [PAD, port], [PAD, enter.y], at(enter)] });
    out.wires.push({ points: [at(leave), [out.w - PAD, leave.y], [out.w - PAD, port], [out.w, port]] });
    out.labels.push({ x: PAD + (LANE - PAD) / 2, y: enter.y, yes: i === 0 });
    y += lane.h + PAD;
  });
  out.h = y;
  out.frames.unshift({ id: `branch:${item.id}`, kind: "branch", x: 0, y: 0, w: out.w, h: out.h, over: item.on, when: item.when });
  return out;
}

function boxOf(shape: Shape, item: Item): Box {
  if (item.type === "step") return cell(shape, item);
  if (item.type === "branch") return branch(shape, item);
  const body = row(boxesOf(shape, item.body));
  return framed(body, { id: `${item.loop}:${body.nodes[0]?.step.key ?? item.id}`, kind: item.loop, over: item.over, at: item.at, when: item.when });
}

/** The boxes of a list of items, with each long run of optional steps gathered into one. */
function boxesOf(shape: Shape, items: Item[]): Box[] {
  const boxes: Box[] = [];
  let run: Step[] = [];
  const flush = () => {
    if (run.length >= SEQUENCE) boxes.push(sequence(shape, run));
    else boxes.push(...run.map((s) => cell(shape, s)));
    run = [];
  };
  for (const item of items) {
    if (item.type === "step" && item.when) run.push(item);
    else { flush(); boxes.push(boxOf(shape, item)); }
  }
  flush();
  return boxes;
}

/** The whole flow, in rows no wider than `width` unless one part alone is. */
export function layout(items: Item[], width = 1400, shape: Shape = SHAPES.compact): Drawing {
  const rows: Box[][] = [[]];
  let used = 0;
  for (const box of boxesOf(shape, items)) {
    if (rows.at(-1)!.length && used + GAP + box.w > width) { rows.push([]); used = 0; }
    used += (rows.at(-1)!.length ? GAP : 0) + box.w;
    rows.at(-1)!.push(box);
  }
  const all = empty(0, 0, 0);
  let y = 0;
  /** The last row's far edges, and where its wire ended. */
  let left = 0, right = 0;
  let last: End | null = null;
  rows.forEach((boxes, i) => {
    const back = i % 2 === 1;
    // a row that goes back is built like the others and then turned over
    const line = back ? mirror(shape, row(boxes)) : row(boxes);
    const x = back ? right - line.w : left;
    put(all, line, x, y);
    const first = moved(line.in, x, y);
    if (last) {
      // outside both rows, so it goes down past everything they hold
      const edge = back ? Math.max(right, x + line.w) + PAD * 1.5 : Math.min(left, x) - PAD * 1.5;
      all.wires.push(join(last, first, [at(last), [edge, last.y], [edge, first.y], at(first)]));
    }
    last = moved(line.out, x, y);
    left = x;
    right = x + line.w;
    y += line.h + ROW;
  });
  return normalised(shape, all);
}

/** Moves everything so the drawing starts at 0, 0. */
function normalised(shape: Shape, b: Box): Drawing {
  const points = b.wires.flatMap((w) => w.points);
  const dx = -Math.min(0, ...b.nodes.map((n) => n.x), ...b.frames.map((f) => f.x), ...points.map((p) => p[0]));
  const dy = -Math.min(0, ...b.nodes.map((n) => n.y), ...b.frames.map((f) => f.y));
  const out = empty(0, 0, 0);
  put(out, b, dx, dy);
  const width = Math.max(0, ...out.nodes.map((n) => n.x + shape.w), ...out.frames.map((f) => f.x + f.w), ...out.wires.flatMap((w) => w.points.map((p) => p[0])));
  const height = Math.max(0, ...out.nodes.map((n) => n.y + shape.h), ...out.frames.map((f) => f.y + f.h));
  return { shape, width, height, nodes: out.nodes, frames: out.frames, wires: out.wires, labels: out.labels };
}
