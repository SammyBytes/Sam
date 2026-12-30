// Where each step goes. Rows read one way, then back the other, so a long flow fits a screen; steps that are only
// sometimes run, one after another, share a numbered frame; a branch has a lane for each side. Pure: no screen here.
import { type Item, type Step } from "./translate";

export const CELL = { w: 128, h: 96, /** Half the drawn square, and where wires meet it. */ half: 32 };
const GAP = 40, ROW = 56, HEAD = 44, PAD = 16, PER_ROW = 5, LANE = 72, SEQUENCE = 4;

export type Point = [number, number];
export type FrameKind = "each" | "parallel" | "repeat" | "sequence" | "branch";
export type Placed = { step: Step; x: number; y: number; order?: number };
export type Frame = { id: string; kind: FrameKind; x: number; y: number; w: number; h: number; over?: string; at?: string; when?: string; count?: number };
export type Label = { x: number; y: number; yes: boolean };
export type Drawing = { width: number; height: number; nodes: Placed[]; frames: Frame[]; wires: Point[][]; labels: Label[] };

/** A part of the drawing: wires come in at `inX` and leave at `outX`, both at the height `port`. */
type Box = { w: number; h: number; port: number; inX: number; outX: number; nodes: Placed[]; frames: Frame[]; wires: Point[][]; labels: Label[] };

const empty = (w: number, h: number, port: number, inX = 0, outX = w): Box => ({ w, h, port, inX, outX, nodes: [], frames: [], wires: [], labels: [] });

function put(into: Box, box: Box, dx: number, dy: number): void {
  for (const n of box.nodes) into.nodes.push({ ...n, x: n.x + dx, y: n.y + dy });
  for (const f of box.frames) into.frames.push({ ...f, x: f.x + dx, y: f.y + dy });
  for (const l of box.labels) into.labels.push({ ...l, x: l.x + dx, y: l.y + dy });
  for (const w of box.wires) into.wires.push(w.map(([x, y]) => [x + dx, y + dy]));
}

/** The same box read from right to left: for the rows that go back. */
const mirror = (b: Box): Box => ({
  w: b.w, h: b.h, port: b.port, inX: b.w - b.inX, outX: b.w - b.outX,
  nodes: b.nodes.map((n) => ({ ...n, x: b.w - n.x - CELL.w })),
  frames: b.frames.map((f) => ({ ...f, x: b.w - f.x - f.w })),
  labels: b.labels.map((l) => ({ ...l, x: b.w - l.x })),
  wires: b.wires.map((w) => w.map(([x, y]) => [b.w - x, y])),
});

const middle = CELL.w / 2;

function cell(step: Step, order?: number): Box {
  const box = empty(CELL.w, CELL.h, CELL.half, middle - CELL.half, middle + CELL.half);
  box.nodes.push({ step, x: 0, y: 0, ...(order ? { order } : {}) });
  return box;
}

/** Side by side on one line. */
function row(boxes: Box[]): Box {
  const port = Math.max(0, ...boxes.map((b) => b.port));
  const out = empty(0, 0, port);
  let x = 0;
  let from: number | null = null;
  for (const b of boxes) {
    const y = port - b.port;
    put(out, b, x, y);
    if (from !== null) out.wires.push([[from, port], [x + b.inX, port]]);
    from = x + b.outX;
    out.h = Math.max(out.h, y + b.h);
    out.w = x + b.w;
    x += b.w + GAP;
  }
  out.inX = boxes[0]?.inX ?? 0;
  out.outX = from ?? 0;
  return out;
}

/** Steps that run one after another, numbered, five to a line; the wire back to the start of the next line is drawn. */
function sequence(steps: Step[]): Box {
  const lines: Box[] = [];
  for (let at = 0; at < steps.length; at += PER_ROW) lines.push(row(steps.slice(at, at + PER_ROW).map((s, i) => cell(s, at + i + 1))));
  const width = Math.max(...lines.map((l) => l.w));
  const out = empty(width + PAD * 4, 0, HEAD + PAD + CELL.half);
  let y = HEAD + PAD;
  let last: Point | null = null;
  let turn = 0;
  for (const line of lines) {
    put(out, line, PAD * 2, y);
    const first: Point = [PAD * 2 + line.inX, y + line.port];
    // the turn goes down past the titles of the line it leaves
    if (last) out.wires.push([last, [turn, last[1]], [turn, y - ROW / 2 + PAD / 2], [PAD, y - ROW / 2 + PAD / 2], [PAD, first[1]], first]);
    last = [PAD * 2 + line.outX, y + line.port];
    turn = PAD * 2 + line.w + PAD / 2;
    y += line.h + ROW - PAD;
  }
  out.h = y - ROW + PAD * 2;
  out.frames.unshift({ id: `seq-${steps[0]!.id}`, kind: "sequence", x: 0, y: 0, w: out.w, h: out.h, count: steps.length });
  return out;
}

/** A frame with its title around what it repeats. */
function framed(inner: Box, frame: Omit<Frame, "x" | "y" | "w" | "h">): Box {
  const w = Math.max(inner.w + PAD * 2, 224);
  const out = empty(w, inner.h + HEAD + PAD, inner.port + HEAD);
  put(out, inner, (w - inner.w) / 2, HEAD);
  out.frames.unshift({ ...frame, x: 0, y: 0, w: out.w, h: out.h });
  return out;
}

/** Yes on top, no below; both leave from one wire and come back to one. */
function branch(item: Extract<Item, { type: "branch" }>): Box {
  // a side with nothing to run is still a way through
  const lanes = [item.yes, item.no].map((items) => (items.length ? row(boxesOf(items)) : empty(CELL.w, CELL.half * 2, CELL.half, middle, middle)));
  const width = Math.max(...lanes.map((l) => l.w));
  const out = empty(width + LANE * 2, 0, HEAD + lanes[0]!.port);
  let y = HEAD;
  lanes.forEach((lane, i) => {
    const at = y + lane.port;
    put(out, lane, LANE, y);
    out.wires.push([[0, out.port], [PAD, out.port], [PAD, at], [LANE + lane.inX, at]]);
    out.wires.push([[LANE + lane.outX, at], [out.w - PAD, at], [out.w - PAD, out.port], [out.w, out.port]]);
    out.labels.push({ x: PAD + (LANE - PAD) / 2, y: at, yes: i === 0 });
    y += lane.h + PAD;
  });
  out.h = y;
  out.frames.unshift({ id: item.id, kind: "branch", x: 0, y: 0, w: out.w, h: out.h, over: item.on, when: item.when });
  return out;
}

function boxOf(item: Item): Box {
  if (item.type === "step") return cell(item);
  if (item.type === "branch") return branch(item);
  return framed(row(boxesOf(item.body)), { id: item.id, kind: item.loop, over: item.over, at: item.at, when: item.when });
}

/** The boxes of a list of items, with each long run of optional steps gathered into one. */
function boxesOf(items: Item[]): Box[] {
  const boxes: Box[] = [];
  let run: Step[] = [];
  const flush = () => {
    if (run.length >= SEQUENCE) boxes.push(sequence(run));
    else boxes.push(...run.map((s) => cell(s)));
    run = [];
  };
  for (const item of items) {
    if (item.type === "step" && item.when) run.push(item);
    else { flush(); boxes.push(boxOf(item)); }
  }
  flush();
  return boxes;
}

/** The whole flow, in rows no wider than `width` unless one part alone is. */
export function layout(items: Item[], width = 1400): Drawing {
  const rows: Box[][] = [[]];
  let used = 0;
  for (const box of boxesOf(items)) {
    if (rows.at(-1)!.length && used + GAP + box.w > width) { rows.push([]); used = 0; }
    used += (rows.at(-1)!.length ? GAP : 0) + box.w;
    rows.at(-1)!.push(box);
  }
  const all = empty(0, 0, 0);
  let y = 0;
  /** Where the last row ended: its far edge, and the wire's end. */
  let left = 0, right = 0;
  let last: Point | null = null;
  rows.forEach((boxes, i) => {
    const back = i % 2 === 1;
    // a row that goes back is built like the others and then turned over
    const flipped = back ? mirror(row(boxes)) : row(boxes);
    const x = back ? right - flipped.w : left;
    put(all, flipped, x, y);
    const first: Point = [x + flipped.inX, y + flipped.port];
    if (last) {
      // outside both rows, so it goes down past everything they hold
      const edge = back ? Math.max(right, x + flipped.w) + PAD * 1.5 : Math.min(left, x) - PAD * 1.5;
      all.wires.push([last, [edge, last[1]], [edge, first[1]], first]);
    }
    last = [x + flipped.outX, y + flipped.port];
    left = x;
    right = x + flipped.w;
    y += flipped.h + ROW;
  });
  return normalised(all);
}

/** Moves everything so the drawing starts at 0, 0. */
function normalised(b: Box): Drawing {
  const xs = [...b.nodes.map((n) => n.x), ...b.frames.map((f) => f.x), ...b.wires.flat().map((p) => p[0])];
  const ys = [...b.nodes.map((n) => n.y), ...b.frames.map((f) => f.y)];
  const dx = -Math.min(0, ...xs), dy = -Math.min(0, ...ys);
  const moved = empty(0, 0, 0);
  put(moved, b, dx, dy);
  const width = Math.max(0, ...moved.nodes.map((n) => n.x + CELL.w), ...moved.frames.map((f) => f.x + f.w), ...moved.wires.flat().map((p) => p[0]));
  const height = Math.max(0, ...moved.nodes.map((n) => n.y + CELL.h), ...moved.frames.map((f) => f.y + f.h));
  return { width, height, nodes: moved.nodes, frames: moved.frames, wires: moved.wires, labels: moved.labels };
}
