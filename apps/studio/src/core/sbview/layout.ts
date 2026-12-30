// Where each step goes. The flow reads one way only, down or to the right, and never comes back. A question opens a
// lane for each answer and they meet again before what follows; `if / else if` on one value is one question. What
// repeats has a frame, and so do the steps that are only sometimes run, one after another. Pure: no screen here.
import { leaves, type Item, type Step } from "./translate";

/** The room a step takes and the part of it that is drawn solid: from `inset` to `w - inset`, `box` tall. */
export type Shape = { w: number; h: number; inset: number; box: number; /** Where wires meet its sides. */ port: number; /** Its name goes under the drawn part. */ named: boolean };
/** A square with its name under it, or a card with what the step is told. */
export const SHAPES = {
  compact: { w: 128, h: 96, inset: 32, box: 64, port: 32, named: true },
  detailed: { w: 232, h: 112, inset: 0, box: 112, port: 56, named: false },
} satisfies Record<string, Shape>;
export type Cards = keyof typeof SHAPES;
export type Way = "down" | "right";
const GAP = 40, HEAD = 44, PAD = 16, SEQUENCE = 4;
/** The room between two lanes, and the size of a question. */
const APART = 24, ASK = 40;

export type Point = [number, number];
export type FrameKind = "each" | "parallel" | "repeat" | "sequence" | "branch";
/** A whole group drawn as one step, until it is opened again. */
export type Folded = Pick<Frame, "kind" | "over" | "at" | "when"> & { count: number };
/** `asked`: a question above already says when it runs. */
export type Placed = { step: Step; x: number; y: number; order?: number; folded?: Folded; asked?: boolean };
export type Rect = { x: number; y: number; w: number; h: number };
/** `keys` are the steps drawn inside. A branch has no box of its own: only its question, at `ask`. */
export type Frame = Rect & { id: string; kind: FrameKind; keys: string[]; over?: string; at?: string; when?: string; count?: number; ask?: Rect };
/** What an answer is called: one of the file's values, or one of Studio's words. */
export type Label = { x: number; y: number } & ({ say: "yes" | "no" | "else" } | { say: "value"; text: string });
/** `from` and `to` are the steps it touches; the wires that split and join a branch touch one or none. */
export type Wire = { from?: string; to?: string; points: Point[] };
/** `x` and `y` are where it starts: 0 until a step is taken above it or to its left. */
export type Drawing = { shape: Shape; way: Way; x: number; y: number; width: number; height: number; nodes: Placed[]; frames: Frame[]; wires: Wire[]; labels: Label[] };

/** Where a wire reaches a part of the drawing or leaves it. */
type End = { x: number; y: number; step?: string };
type Box = { w: number; h: number; in: End; out: End; nodes: Placed[]; frames: Frame[]; wires: Wire[]; labels: Label[] };

type Draw = { shape: Shape; way: Way; folded: ReadonlySet<string> };

const empty = (w: number, h: number): Box => ({ w, h, in: { x: 0, y: 0 }, out: { x: 0, y: 0 }, nodes: [], frames: [], wires: [], labels: [] });

// Everything below is worked out as "along" the flow and "across" it, and turned into a place here.
const point = (d: Draw, along: number, across: number): Point => (d.way === "down" ? [across, along] : [along, across]);
const length = (d: Draw, b: { w: number; h: number }) => (d.way === "down" ? b.h : b.w);
const breadth = (d: Draw, b: { w: number; h: number }) => (d.way === "down" ? b.w : b.h);
const sized = (d: Draw, along: number, across: number): Box => empty(...point(d, along, across));
const across = (d: Draw, e: End) => (d.way === "down" ? e.x : e.y);
const end = (d: Draw, a: number, c: number, step?: string): End => { const [x, y] = point(d, a, c); return { x, y, ...(step ? { step } : {}) }; };

function put(into: Box, box: Box, dx: number, dy: number): void {
  for (const n of box.nodes) into.nodes.push({ ...n, x: n.x + dx, y: n.y + dy });
  for (const f of box.frames) into.frames.push({ ...f, x: f.x + dx, y: f.y + dy, ...(f.ask ? { ask: { ...f.ask, x: f.ask.x + dx, y: f.ask.y + dy } } : {}) });
  for (const l of box.labels) into.labels.push({ ...l, x: l.x + dx, y: l.y + dy });
  for (const w of box.wires) into.wires.push({ ...w, points: w.points.map(([x, y]) => [x + dx, y + dy]) });
}

const moved = (e: End, dx: number, dy: number): End => ({ ...e, x: e.x + dx, y: e.y + dy });
const at = (e: End): Point => [e.x, e.y];
/** Without the points where nothing turns. */
const straight = (points: Point[]): Point[] => points.filter((p, i) => i === 0 || i === points.length - 1 || !((points[i - 1]![0] === p[0] && p[0] === points[i + 1]![0]) || (points[i - 1]![1] === p[1] && p[1] === points[i + 1]![1])));
const join = (from: End, to: End, points: Point[]): Wire => ({ ...(from.step ? { from: from.step } : {}), ...(to.step ? { to: to.step } : {}), points: straight(points) });

/** The lowest a wire may leave a step from: under its name, if it has one. */
export const under = (s: Shape): number => (s.named ? s.h - 8 : s.box);

function cell(d: Draw, step: Step, order?: number, asked?: boolean): Box {
  const { shape } = d;
  const box = empty(shape.w, shape.h);
  const down = d.way === "down";
  box.in = { x: down ? shape.w / 2 : shape.inset, y: down ? 0 : shape.port, step: step.key };
  box.out = { x: down ? shape.w / 2 : shape.w - shape.inset, y: down ? under(shape) : shape.port, step: step.key };
  box.nodes.push({ step, x: 0, y: 0, ...(order ? { order } : {}), ...(asked ? { asked } : {}) });
  return box;
}

/** One after another, all on one line, so the wires between them are straight. */
function chain(d: Draw, boxes: Box[]): Box {
  if (!boxes.length) return empty(0, 0);
  const line = Math.max(...boxes.map((b) => across(d, b.in)));
  const wide = Math.max(...boxes.map((b) => line - across(d, b.in) + breadth(d, b)));
  let a = 0;
  let from: End | null = null;
  const placed: [Box, number, number][] = [];
  for (const b of boxes) {
    placed.push([b, a, line - across(d, b.in)]);
    a += length(d, b) + GAP;
  }
  const out = sized(d, a - GAP, wide);
  for (const [b, start, side] of placed) {
    const [dx, dy] = point(d, start, side);
    put(out, b, dx, dy);
    const enter = moved(b.in, dx, dy);
    if (from) out.wires.push(join(from, enter, [at(from), at(enter)]));
    else out.in = enter;
    from = moved(b.out, dx, dy);
  }
  out.out = from!;
  return out;
}

/** A frame with its title around what it holds. The wire goes in and out through the middle of its sides. */
function framed(inner: Box, frame: Omit<Frame, "x" | "y" | "w" | "h" | "keys">): Box {
  const w = Math.max(inner.w + PAD * 2, 288);
  const out = empty(w, inner.h + HEAD + PAD);
  const x = (w - inner.w) / 2;
  put(out, inner, x, HEAD);
  out.in = moved(inner.in, x, HEAD);
  out.out = moved(inner.out, x, HEAD);
  out.frames.unshift({ ...frame, x: 0, y: 0, w: out.w, h: out.h, keys: out.nodes.map((n) => n.step.key) });
  return out;
}

/** Steps that are only sometimes run, one after another, numbered. */
const sequence = (d: Draw, steps: Step[]): Box =>
  framed(chain(d, steps.map((s, i) => cell(d, s, i + 1))), { id: `sequence:${steps[0]!.key}`, kind: "sequence", count: steps.length });

type Answer = ({ say: "yes" | "no" | "else" } | { say: "value"; text: string }) & { items: Item[]; box?: Box };

const worded = (a: Answer): string => (a.say === "value" ? a.text : a.say);
const wide = (a: Answer) => worded(a).length * 7 + 28;
export const askWidth = (text: string) => Math.max(160, Math.min(320, text.length * 7.2 + 64));

/**
 * A question and a lane for each answer, side by side across the flow. They leave from the question and meet at one
 * point; an answer that returns stops where it is. An answer with nothing to run is a line straight through, and
 * the flow stays on it.
 */
function fork(d: Draw, id: string, over: string, when: string | undefined, answers: Answer[], asked = false): Box {
  const down = d.way === "down";
  const lanes = answers.map((a) => {
    const inner = a.box ?? (a.items.length ? chain(d, boxesOf(d, a.items)) : null);
    // across, a lane holds its steps and the name of its answer
    const own = inner ? breadth(d, inner) : 0;
    const least = down ? wide(a) : 32;
    const size = Math.max(own, least);
    const port = inner ? across(d, inner.in) + (size - own) / 2 : size / 2;
    return { answer: a, inner, size, port, shift: (size - own) / 2 };
  });
  let at0 = 0;
  const starts = lanes.map((l) => { const s = at0; at0 += l.size + APART; return s; });
  const total = at0 - APART;
  const ports = lanes.map((l, i) => starts[i]! + l.port);
  const bare = lanes.findIndex((l) => !l.inner);
  const middle = lanes.length % 2 ? ports[(lanes.length - 1) / 2]! : (ports[0]! + ports.at(-1)!) / 2;
  const line = bare >= 0 && lanes.filter((l) => !l.inner).length === 1 ? ports[bare]! : middle;

  const words = when ? `${over} · ${when}` : over;
  const ask = { w: askWidth(words), h: ASK };
  const askLong = length(d, ask), askWide = breadth(d, ask);
  // the question may be wider than what hangs from it
  const lead = Math.max(0, askWide / 2 - line);
  const all = Math.max(total + lead, line + lead + askWide / 2);

  // along: the question, the turn to each lane, the answer's name, the lanes, the turn back
  const bus = askLong + 16;
  const tag = down ? 34 : Math.max(...answers.map(wide)) + 24;
  const top = bus + tag;
  const longest = Math.max(32, ...lanes.map((l) => (l.inner ? length(d, l.inner) : 0)));
  const back = top + longest + 16;
  const whole = back + 16;
  const out = sized(d, whole, all);
  const spine = line + lead;
  out.in = end(d, 0, spine);
  out.out = end(d, whole, spine);

  lanes.forEach((lane, i) => {
    const port = ports[i]! + lead;
    let enter = end(d, top, port), leave = end(d, top, port);
    if (lane.inner) {
      const [dx, dy] = point(d, top, starts[i]! + lead + lane.shift);
      put(out, lane.inner, dx, dy);
      enter = moved(lane.inner.in, dx, dy);
      leave = moved(lane.inner.out, dx, dy);
    }
    // the wire starts under the question, so that the way through it is one line
    out.wires.push(join(out.in, enter, [at(out.in), point(d, bus, spine), point(d, bus, port), at(enter)]));
    if (!leaves(lane.answer.items)) out.wires.push(join(leave, out.out, [at(leave), point(d, back, across(d, leave)), point(d, back, spine), at(out.out)]));
    const [x, y] = point(d, bus + tag / 2, port);
    const a = lane.answer;
    out.labels.push(a.say === "value" ? { x, y, say: a.say, text: a.text } : { x, y, say: a.say });
  });

  const [ax, ay] = down ? [spine - ask.w / 2, 0] : [0, spine - ask.h / 2];
  if (asked) for (const n of out.nodes) n.asked = true;
  out.frames.unshift({ id, kind: "branch", x: 0, y: 0, w: out.w, h: out.h, over, when, ask: { x: ax, y: ay, ...ask }, keys: out.nodes.map((n) => n.step.key) });
  return out;
}

const EQUALS = /^(.+?) == ("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)$/;

/** A branch as a question and its answers: a chain of `else if` on one value is a single question. */
export function answersOf(item: Extract<Item, { type: "branch" }>): { over: string; answers: Answer[] } {
  const first = EQUALS.exec(item.on);
  if (!first) return { over: item.on, answers: [{ say: "yes", items: item.yes }, { say: "no", items: item.no }] };
  const over = first[1]!;
  const value = (v: string) => v.replace(/^"|"$/g, "");
  const answers: Answer[] = [{ say: "value", text: value(first[2]!), items: item.yes }];
  let rest = item.no;
  for (;;) {
    const only = rest.length === 1 ? rest[0]! : null;
    const next = only?.type === "branch" && !only.when ? EQUALS.exec(only.on) : null;
    if (!next || next[1] !== over || only?.type !== "branch") break;
    answers.push({ say: "value", text: value(next[2]!), items: only.yes });
    rest = only.no;
  }
  answers.push({ say: "else", items: rest });
  return { over, answers };
}

const stepsIn = (item: Item): Step[] => (item.type === "step" ? [item] : (item.type === "loop" ? item.body : [...item.yes, ...item.no]).flatMap(stepsIn));
const firstKey = (item: Item): string => stepsIn(item)[0]?.key ?? (item.type === "step" ? item.key : item.id);

function boxOf(d: Draw, item: Item): Box {
  if (item.type === "step") return cell(d, item);
  const id = item.type === "branch" ? `branch:${firstKey(item)}` : `${item.loop}:${firstKey(item)}`;
  const kind: FrameKind = item.type === "branch" ? "branch" : item.loop;
  const words = item.type === "branch" ? { over: item.on, when: item.when } : { over: item.over, at: item.at, when: item.when };
  if (d.folded.has(id)) return closed(d, id, { kind, ...words, count: stepsIn(item).length });
  if (item.type === "branch") {
    const { over, answers } = answersOf(item);
    return fork(d, id, over, item.when, answers);
  }
  return framed(chain(d, boxesOf(d, item.body)), { id, kind, ...words });
}

/** A folded group: one step's room, and what it holds. */
function closed(d: Draw, id: string, folded: Folded): Box {
  const box = cell(d, { type: "step", id, key: id, kind: "flow", name: "", details: [] });
  box.nodes[0]!.folded = folded;
  return box;
}

/**
 * The boxes of a list of items. Steps that follow one another under the same condition hang from one question;
 * a long run of steps with a condition each is gathered into one numbered frame.
 */
function boxesOf(d: Draw, items: Item[]): Box[] {
  const boxes: Box[] = [];
  let run: Step[] = [];
  const flush = () => {
    const id = `sequence:${run[0]?.key}`;
    if (run.length < SEQUENCE) boxes.push(...run.map((s) => cell(d, s)));
    else boxes.push(d.folded.has(id) ? closed(d, id, { kind: "sequence", count: run.length }) : sequence(d, run));
    run = [];
  };
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    if (item.type === "step" && item.when) {
      let to = i + 1;
      while (items[to]?.type === "step" && (items[to] as Step).when === item.when) to++;
      if (to - i < 2) { run.push(item); continue; }
      flush();
      const steps = items.slice(i, to) as Step[];
      const key = `branch:${item.key}`;
      boxes.push(d.folded.has(key) ? closed(d, key, { kind: "branch", over: item.when, count: steps.length })
        : fork(d, key, item.when, undefined, [{ say: "yes", items: steps, box: chain(d, steps.map((s) => cell(d, s))) }, { say: "no", items: [] }], true));
      i = to - 1;
    } else { flush(); boxes.push(boxOf(d, item)); }
  }
  flush();
  return boxes;
}

/** The whole flow, read down or to the right; `folded` holds the closed groups' ids. */
export function layout(items: Item[], way: Way = "down", shape: Shape = SHAPES.compact, folded: ReadonlySet<string> = new Set()): Drawing {
  const d = { shape, way, folded };
  return normalised(d, chain(d, boxesOf(d, items)));
}

/** Moves everything so the drawing starts at 0, 0. */
function normalised({ shape, way }: Draw, b: Box): Drawing {
  const points = b.wires.flatMap((w) => w.points);
  const dx = -Math.min(0, ...b.nodes.map((n) => n.x), ...b.frames.map((f) => f.x), ...points.map((p) => p[0]));
  const dy = -Math.min(0, ...b.nodes.map((n) => n.y), ...b.frames.map((f) => f.y));
  const out = empty(0, 0);
  put(out, b, dx, dy);
  const width = Math.max(0, ...out.nodes.map((n) => n.x + shape.w), ...out.frames.map((f) => f.x + f.w), ...out.wires.flatMap((w) => w.points.map((p) => p[0])));
  const height = Math.max(0, ...out.nodes.map((n) => n.y + shape.h), ...out.frames.map((f) => f.y + f.h));
  return { shape, way, x: 0, y: 0, width, height, nodes: out.nodes, frames: out.frames, wires: out.wires, labels: out.labels };
}
