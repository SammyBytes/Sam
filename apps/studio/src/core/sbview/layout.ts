// Where each step goes. Rows read one way, then back the other, so a long flow fits a screen; steps that are only
// sometimes run, one after another, share a numbered frame; a branch has a lane for each side. Pure: no screen here.
import { leaves, type Item, type Step } from "./translate";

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
/** A whole group drawn as one step, until it is opened again. */
export type Folded = Pick<Frame, "kind" | "over" | "at" | "when"> & { count: number };
export type Placed = { step: Step; x: number; y: number; order?: number; folded?: Folded };
/** `keys` are the steps drawn inside; a `round` one is a repetition drawn as a circle. */
export type Frame = { id: string; kind: FrameKind; x: number; y: number; w: number; h: number; keys: string[]; over?: string; at?: string; when?: string; count?: number; round?: boolean };
export type Label = { x: number; y: number; yes: boolean };
/** `from` and `to` are the steps it touches; the wires that split and join a branch touch one or none. */
export type Wire = { from?: string; to?: string; points: Point[]; /** Part of a circle: drawn as it comes. */ curve?: boolean };
/** `x` and `y` are where it starts: 0 until a step is taken above it or to its left. */
export type Drawing = { shape: Shape; x: number; y: number; width: number; height: number; nodes: Placed[]; frames: Frame[]; wires: Wire[]; labels: Label[] };

/** Where a wire reaches a part of the drawing or leaves it: at its first step and at its last one, wherever those are. */
type End = { x: number; y: number; step?: string; /** The wire's way from the step to here, when it is not level with it. */ lead?: Point[] };
type Box = { w: number; h: number; in: End; out: End; nodes: Placed[]; frames: Frame[]; wires: Wire[]; labels: Label[] };

const empty = (w: number, h: number, port: number, inX = 0, outX = w): Box => ({ w, h, in: { x: inX, y: port }, out: { x: outX, y: port }, nodes: [], frames: [], wires: [], labels: [] });

function put(into: Box, box: Box, dx: number, dy: number): void {
  for (const n of box.nodes) into.nodes.push({ ...n, x: n.x + dx, y: n.y + dy });
  for (const f of box.frames) into.frames.push({ ...f, x: f.x + dx, y: f.y + dy });
  for (const l of box.labels) into.labels.push({ ...l, x: l.x + dx, y: l.y + dy });
  for (const w of box.wires) into.wires.push({ ...w, points: w.points.map(([x, y]) => [x + dx, y + dy]) });
}

const moved = (e: End, dx: number, dy: number): End => ({ ...e, x: e.x + dx, y: e.y + dy, ...(e.lead ? { lead: e.lead.map(([x, y]) => [x + dx, y + dy] as Point) } : {}) });
const at = (e: End): Point => [e.x, e.y];
const join = (from: End, to: End, points: Point[]): Wire => ({ ...(from.step ? { from: from.step } : {}), ...(to.step ? { to: to.step } : {}), points: [...(from.lead ?? []), ...points] });
const across = (w: number, e: End): End => ({ ...e, x: w - e.x, ...(e.lead ? { lead: e.lead.map(([x, y]) => [w - x, y] as Point) } : {}) });

/** The same box read from right to left: for the rows that go back. */
const mirror = (shape: Shape, b: Box): Box => ({
  w: b.w, h: b.h, in: across(b.w, b.in), out: across(b.w, b.out),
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
  out.frames.unshift({ id: `sequence:${steps[0]!.key}`, kind: "sequence", x: 0, y: 0, w: out.w, h: out.h, count: steps.length, keys: steps.map((s) => s.key) });
  return out;
}

/** A frame with its title around what it repeats. */
function framed(inner: Box, frame: Omit<Frame, "x" | "y" | "w" | "h" | "keys">): Box {
  const w = Math.max(inner.w + PAD * 2, 288);
  const out = empty(w, inner.h + HEAD + PAD, 0);
  const x = (w - inner.w) / 2;
  put(out, inner, x, HEAD);
  out.in = moved(inner.in, x, HEAD);
  out.out = moved(inner.out, x, HEAD);
  out.frames.unshift({ ...frame, x: 0, y: 0, w: out.w, h: out.h, keys: out.nodes.map((n) => n.step.key) });
  return out;
}

/** The lowest a wire may leave a step from: under its name, if it has one. */
export const under = (s: Shape): number => (s.named ? s.h - 8 : s.box);

/**
 * A repetition of steps one after another, as the circle it is: clockwise from the left, the last one back to the
 * first, and the way out under the last.
 */
function ring(shape: Shape, steps: Step[], frame: Omit<Frame, "x" | "y" | "w" | "h" | "keys">): Box {
  const many = steps.length;
  const radius = Math.max(shape.named ? 176 : 232, (Math.hypot(shape.w, shape.h) + GAP * 2) / (2 * Math.sin(Math.PI / many)));
  const cx = radius + shape.w / 2, cy = radius + shape.box / 2 + PAD;
  const angle = (i: number) => Math.PI + (i * 2 * Math.PI) / many;
  const at = (a: number): Point => [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
  const places = steps.map((_, i) => { const [x, y] = at(angle(i)); return [x - shape.w / 2, y - shape.box / 2] as Point; });
  // the arcs reach the whole circle, even when no step sits at its foot
  const bottom = Math.max(cy + radius, ...places.map(([, y]) => y + shape.h)) + PAD * 1.5;
  const out = empty(radius * 2 + shape.w, bottom + PAD, 0);
  steps.forEach((step, i) => out.nodes.push({ step, x: places[i]![0], y: places[i]![1] }));
  const covered = (i: number, [x, y]: Point) => {
    const [left, top] = places[i]!;
    const gap = 6;
    return (x > left + shape.inset - gap && x < left + shape.w - shape.inset + gap && y > top - gap && y < top + shape.box + gap)
      || (shape.named && x > left - gap && x < left + shape.w + gap && y >= top + shape.box && y < top + shape.h);
  };
  const degree = Math.PI / 180;
  steps.forEach((step, i) => {
    const next = (i + 1) % many;
    let a = angle(i), b = angle(i + 1);
    while (a < b && covered(i, at(a))) a += degree;
    while (b > a && covered(next, at(b))) b -= degree;
    const pieces = Math.max(1, Math.ceil((b - a) / (4 * degree)));
    out.wires.push({ from: step.key, to: steps[next]!.key, curve: true, points: Array.from({ length: pieces + 1 }, (_, k) => at(a + ((b - a) * k) / pieces)) });
  });
  const first = places[0]!, last = places[many - 1]!;
  out.in = { x: first[0] + shape.inset, y: first[1] + shape.port, step: steps[0]!.key };
  out.out = { x: out.w, y: bottom, step: steps[many - 1]!.key, lead: [[last[0] + shape.w / 2, last[1] + under(shape)], [last[0] + shape.w / 2, bottom]] };
  out.frames.push({ ...frame, round: true, x: 0, y: 0, w: out.w, h: out.h, keys: steps.map((s) => s.key) });
  return out;
}

/** Yes on top, no below; both leave from one wire and come back to one. */
function branch(draw: Draw, item: Extract<Item, { type: "branch" }>): Box {
  const { shape } = draw;
  // a side with nothing to run is still a way through
  const lanes = [item.yes, item.no].map((items) => (items.length ? row(boxesOf(draw, items)) : empty(shape.w, shape.port * 2, shape.port, shape.w / 2, shape.w / 2)));
  const width = Math.max(...lanes.map((l) => l.w));
  const port = HEAD + lanes[0]!.in.y;
  const out = empty(width + LANE * 2, 0, port);
  const fork: End = { x: 0, y: port }, meet: End = { x: width + LANE * 2, y: port };
  let y = HEAD;
  lanes.forEach((lane, i) => {
    const enter = moved(lane.in, LANE, y), leave = moved(lane.out, LANE, y);
    put(out, lane, LANE, y);
    out.wires.push(join(fork, enter, [at(fork), [PAD, port], [PAD, enter.y], at(enter)]));
    // a side that returns stops there
    if (!leaves(i === 0 ? item.yes : item.no)) out.wires.push(join(leave, meet, [at(leave), [out.w - PAD, leave.y], [out.w - PAD, port], at(meet)]));
    out.labels.push({ x: PAD + (LANE - PAD) / 2, y: enter.y, yes: i === 0 });
    y += lane.h + PAD;
  });
  out.h = y;
  out.frames.unshift({ id: `branch:${firstKey(item)}`, kind: "branch", x: 0, y: 0, w: out.w, h: out.h, over: item.on, when: item.when, keys: out.nodes.map((n) => n.step.key) });
  return out;
}

const stepsIn = (item: Item): Step[] => (item.type === "step" ? [item] : (item.type === "loop" ? item.body : [...item.yes, ...item.no]).flatMap(stepsIn));
const firstKey = (item: Item): string => stepsIn(item)[0]?.key ?? (item.type === "step" ? item.key : item.id);

type Draw = { shape: Shape; folded: ReadonlySet<string> };

function boxOf(draw: Draw, item: Item): Box {
  if (item.type === "step") return cell(draw.shape, item);
  const id = item.type === "branch" ? `branch:${firstKey(item)}` : `${item.loop}:${firstKey(item)}`;
  const kind: FrameKind = item.type === "branch" ? "branch" : item.loop;
  const words = item.type === "branch" ? { over: item.on, when: item.when } : { over: item.over, at: item.at, when: item.when };
  if (draw.folded.has(id)) return closed(draw, id, { kind, ...words, count: stepsIn(item).length });
  if (item.type === "branch") return branch(draw, item);
  const frame = { id, kind, ...words };
  if (item.loop === "repeat" && item.body.length > 1 && item.body.every((i) => i.type === "step")) return ring(draw.shape, item.body as Step[], frame);
  return framed(row(boxesOf(draw, item.body)), frame);
}

/** A folded group: one step's room, and what it holds. */
function closed(draw: Draw, id: string, folded: Folded): Box {
  const box = cell(draw.shape, { type: "step", id, key: id, kind: "flow", name: "", details: [] });
  box.nodes[0]!.folded = folded;
  return box;
}

/** The boxes of a list of items, with each long run of optional steps gathered into one. */
function boxesOf(draw: Draw, items: Item[]): Box[] {
  const boxes: Box[] = [];
  let run: Step[] = [];
  const flush = () => {
    const id = `sequence:${run[0]?.key}`;
    if (run.length < SEQUENCE) boxes.push(...run.map((s) => cell(draw.shape, s)));
    else boxes.push(draw.folded.has(id) ? closed(draw, id, { kind: "sequence", count: run.length }) : sequence(draw.shape, run));
    run = [];
  };
  for (const item of items) {
    if (item.type === "step" && item.when) run.push(item);
    else { flush(); boxes.push(boxOf(draw, item)); }
  }
  flush();
  return boxes;
}

/** The whole flow, in rows no wider than `width` unless one part alone is; `folded` holds the closed groups' ids. */
export function layout(items: Item[], width = 1400, shape: Shape = SHAPES.compact, folded: ReadonlySet<string> = new Set()): Drawing {
  const rows: Box[][] = [[]];
  let used = 0;
  for (const box of boxesOf({ shape, folded }, items)) {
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
  return { shape, x: 0, y: 0, width, height, nodes: out.nodes, frames: out.frames, wires: out.wires, labels: out.labels };
}
