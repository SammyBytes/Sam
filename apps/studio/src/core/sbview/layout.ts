// Where each step goes. To the right, rows read one way and then back the other, so a long flow fits a screen; down,
// it is one column. A question opens a lane for each answer and they meet again before what follows; `if / else if`
// on one value is one question, and nothing is boxed inside a box for it. A repetition of steps is a circle. Pure.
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
const GAP = 40, ROW = 56, HEAD = 44, PAD = 16, PER_ROW = 5, SEQUENCE = 4;
/** The room between two lanes, and the size of a question. */
const APART = 24, ASK = 40;

export type Point = [number, number];
export type FrameKind = "each" | "parallel" | "repeat" | "sequence" | "branch";
/** A whole group drawn as one step, until it is opened again. */
export type Folded = Pick<Frame, "kind" | "over" | "at" | "when"> & { count: number; /** A question's, and the room it takes to say it. */ answers?: Label[]; width?: number };
/** `asked`: a question above already says when it runs. */
export type Placed = { step: Step; x: number; y: number; order?: number; folded?: Folded; asked?: boolean };
export type Rect = { x: number; y: number; w: number; h: number };
/** `keys` are the steps drawn inside. A branch has no box of its own: only its question, at `ask`. */
export type Frame = Rect & { id: string; kind: FrameKind; keys: string[]; over?: string; at?: string; when?: string; count?: number; ask?: Rect; /** A repetition drawn as a circle. */ round?: boolean };
/** What an answer is called: one of the file's values, or one of Studio's words. */
export type Label = { x: number; y: number } & ({ say: "yes" | "no" | "else" } | { say: "value"; text: string });
/** `from` and `to` are the steps it touches; the wires that split and join a branch touch one or none. */
export type Wire = { from?: string; to?: string; points: Point[]; /** Part of a circle: drawn as it comes. */ curve?: boolean };
/** `x` and `y` are where it starts: 0 until a step is taken above it or to its left. */
export type Drawing = { shape: Shape; way: Way; x: number; y: number; width: number; height: number; nodes: Placed[]; frames: Frame[]; wires: Wire[]; labels: Label[] };

/** Where a wire reaches a part of the drawing or leaves it. */
type End = { x: number; y: number; step?: string; /** The wire's way from the step to here, when it is not level with it. */ lead?: Point[]; /** And from here into the step. */ tail?: Point[] };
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

const shifted = (points: Point[], f: (p: Point) => Point): Point[] => points.map(f);
const mapped = (e: End, f: (p: Point) => Point): End => { const [x, y] = f([e.x, e.y]); return { ...e, x, y, ...(e.lead ? { lead: shifted(e.lead, f) } : {}), ...(e.tail ? { tail: shifted(e.tail, f) } : {}) }; };
const moved = (e: End, dx: number, dy: number): End => mapped(e, ([x, y]) => [x + dx, y + dy]);
const at = (e: End): Point => [e.x, e.y];
/** Without the points where nothing turns. */
const straight = (points: Point[]): Point[] => points.filter((p, i) => i === 0 || i === points.length - 1 || !((points[i - 1]![0] === p[0] && p[0] === points[i + 1]![0]) || (points[i - 1]![1] === p[1] && p[1] === points[i + 1]![1])));
const join = (from: End, to: End, points: Point[]): Wire => ({ ...(from.step ? { from: from.step } : {}), ...(to.step ? { to: to.step } : {}), points: straight([...(from.lead ?? []), ...points, ...(to.tail ?? [])]) });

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

/** One after another, each one level with where the one before it ends, so the wire between them is straight. */
function chain(d: Draw, boxes: Box[]): Box {
  if (!boxes.length) return empty(0, 0);
  const sides: number[] = [];
  let line = 0;
  boxes.forEach((b, i) => {
    sides.push(i ? line - across(d, b.in) : 0);
    line = sides[i]! + across(d, b.out);
  });
  const least = Math.min(0, ...sides);
  const wide = Math.max(...boxes.map((b, i) => sides[i]! - least + breadth(d, b)));
  const long = boxes.reduce((n, b) => n + length(d, b) + GAP, -GAP);
  const out = sized(d, long, wide);
  let a = 0;
  let from: End | null = null;
  boxes.forEach((b, i) => {
    const [dx, dy] = point(d, a, sides[i]! - least);
    put(out, b, dx, dy);
    const enter = moved(b.in, dx, dy);
    if (from) out.wires.push(join(from, enter, [at(from), at(enter)]));
    else out.in = enter;
    from = moved(b.out, dx, dy);
    a += length(d, b) + GAP;
  });
  out.out = from!;
  return out;
}

/** The same box read from right to left: for the rows that go back. */
function mirror(shape: Shape, b: Box): Box {
  const flip = ([x, y]: Point): Point => [b.w - x, y];
  return {
    w: b.w, h: b.h, in: mapped(b.in, flip), out: mapped(b.out, flip),
    nodes: b.nodes.map((n) => ({ ...n, x: b.w - n.x - shape.w })),
    frames: b.frames.map((f) => ({ ...f, x: b.w - f.x - f.w, ...(f.ask ? { ask: { ...f.ask, x: b.w - f.ask.x - f.ask.w } } : {}) })),
    labels: b.labels.map((l) => ({ ...l, x: b.w - l.x })),
    wires: b.wires.map((w) => ({ ...w, points: w.points.map(flip) })),
  };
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

/** Steps that are only sometimes run, one after another, numbered; to the right, five to a line and on to the next. */
function sequence(d: Draw, steps: Step[]): Box {
  const frame = { id: `sequence:${steps[0]!.key}`, kind: "sequence" as const, count: steps.length };
  if (d.way === "down") return framed(chain(d, steps.map((s, i) => cell(d, s, i + 1))), frame);
  const lines: Box[] = [];
  for (let from = 0; from < steps.length; from += PER_ROW) lines.push(chain(d, steps.slice(from, from + PER_ROW).map((s, i) => cell(d, s, from + i + 1))));
  const width = Math.max(...lines.map((l) => l.w));
  const out = empty(width + PAD * 4, 0);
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
  out.frames.unshift({ ...frame, x: 0, y: 0, w: out.w, h: out.h, keys: steps.map((s) => s.key) });
  return out;
}

/**
 * A repetition of steps one after another, as the circle it is: clockwise from the left, the last one back to the
 * first, and the way out under the last. Reading down, the way in comes from above and the way out goes to the middle.
 */
function ring(d: Draw, steps: Step[], frame: Omit<Frame, "x" | "y" | "w" | "h" | "keys">): Box {
  const { shape } = d;
  const down = d.way === "down";
  const many = steps.length;
  const radius = Math.max(shape.named ? 176 : 232, (Math.hypot(shape.w, shape.h) + GAP * 2) / (2 * Math.sin(Math.PI / many)));
  const cx = radius + shape.w / 2, cy = radius + shape.box / 2 + PAD;
  const angle = (i: number) => Math.PI + (i * 2 * Math.PI) / many;
  const on = (a: number): Point => [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
  const places = steps.map((_, i) => { const [x, y] = on(angle(i)); return [x - shape.w / 2, y - shape.box / 2] as Point; });
  // the arcs reach the whole circle, even when no step sits at its foot
  const bottom = Math.max(cy + radius, ...places.map(([, y]) => y + shape.h)) + PAD * 1.5;
  const out = empty(radius * 2 + shape.w, bottom + PAD);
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
    while (a < b && covered(i, on(a))) a += degree;
    while (b > a && covered(next, on(b))) b -= degree;
    const pieces = Math.max(1, Math.ceil((b - a) / (4 * degree)));
    out.wires.push({ from: step.key, to: steps[next]!.key, curve: true, points: Array.from({ length: pieces + 1 }, (_, k) => on(a + ((b - a) * k) / pieces)) });
  });
  const first = places[0]!, last = places[many - 1]!;
  const middle = last[0] + shape.w / 2;
  out.in = down ? { x: cx, y: 0, step: steps[0]!.key, tail: [[first[0] + shape.w / 2, 0], [first[0] + shape.w / 2, first[1]]] }
    : { x: first[0] + shape.inset, y: first[1] + shape.port, step: steps[0]!.key };
  out.out = { x: down ? cx : out.w, y: bottom, step: steps[many - 1]!.key, lead: [[middle, last[1] + under(shape)], [middle, bottom]] };
  out.frames.push({ ...frame, round: true, x: 0, y: 0, w: out.w, h: out.h, keys: steps.map((s) => s.key) });
  return out;
}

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
  if (item.type === "branch") {
    const { over, answers } = answersOf(item);
    if (d.folded.has(id)) return asked(d, id, over, item.when, answers, stepsIn(item).length);
    return fork(d, id, over, item.when, answers);
  }
  if (d.folded.has(id)) return closed(d, id, { kind, ...words, count: stepsIn(item).length });
  const frame = { id, kind, ...words };
  if (item.loop === "repeat" && item.body.length > 1 && item.body.every((i) => i.type === "step")) return ring(d, item.body as Step[], frame);
  return framed(chain(d, boxesOf(d, item.body)), frame);
}

/** A folded group: one step's room, and what it holds. */
function closed(d: Draw, id: string, folded: Folded): Box {
  const box = cell(d, { type: "step", id, key: id, kind: "flow", name: "", details: [] });
  box.nodes[0]!.folded = folded;
  return box;
}

/** A folded question: still a question, as wide as its words, with the wires ending at its sides. */
function asked(d: Draw, id: string, over: string, when: string | undefined, answers: Answer[], count: number): Box {
  // never narrower than a step, so no wire ends short of it or inside it
  // the answers are written under it, smaller
  const under = answers.reduce((n, a) => n + (a.say === "value" ? a.text.length : 9) + 3, -3);
  const width = Math.max(askWidth(when ? `${over} · ${when}` : over), Math.min(320, under * 6 + 64), d.shape.w - d.shape.inset * 2);
  const names = answers.map((a): Label => (a.say === "value" ? { x: 0, y: 0, say: a.say, text: a.text } : { x: 0, y: 0, say: a.say }));
  const box = closed(d, id, { kind: "branch", over, when, count, answers: names, width });
  const room = Math.max(box.w, width);
  const side = (room - box.w) / 2;
  const out = empty(room, box.h);
  put(out, box, side, 0);
  const down = d.way === "down";
  out.in = down ? moved(box.in, side, 0) : { ...box.in, x: (room - width) / 2 };
  out.out = down ? moved(box.out, side, 0) : { ...box.out, x: (room + width) / 2 };
  return out;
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
      const answers: Answer[] = [{ say: "yes", items: steps }, { say: "no", items: [] }];
      boxes.push(d.folded.has(key) ? asked(d, key, item.when, undefined, answers, steps.length)
        : fork(d, key, item.when, undefined, [{ ...answers[0]!, box: chain(d, steps.map((s) => cell(d, s))) }, answers[1]!], true));
      i = to - 1;
    } else { flush(); boxes.push(boxOf(d, item)); }
  }
  flush();
  return boxes;
}

/**
 * The whole flow; `folded` holds the closed groups' ids. To the right it is cut in rows no wider than `width` (unless
 * one part alone is), every other one read backwards.
 */
export function layout(items: Item[], way: Way = "down", shape: Shape = SHAPES.compact, folded: ReadonlySet<string> = new Set(), width = 1400): Drawing {
  const d = { shape, way, folded };
  const boxes = boxesOf(d, items);
  if (way === "down") return normalised(d, chain(d, boxes));
  const rows: Box[][] = [[]];
  let used = 0;
  for (const box of boxes) {
    if (rows.at(-1)!.length && used + GAP + box.w > width) { rows.push([]); used = 0; }
    used += (rows.at(-1)!.length ? GAP : 0) + box.w;
    rows.at(-1)!.push(box);
  }
  const all = empty(0, 0);
  let y = 0;
  /** The last row's far edges, and where its wire ended. */
  let left = 0, right = 0;
  let last: End | null = null;
  rows.forEach((row, i) => {
    const back = i % 2 === 1;
    // a row that goes back is built like the others and then turned over
    const line = back ? mirror(shape, chain(d, row)) : chain(d, row);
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
  return normalised(d, all);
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
