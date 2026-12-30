// Steps a person has taken somewhere else: the frames grow to hold them and the wires go round, under no card.
import { type Drawing, type Placed, type Point, type Wire } from "./layout";
import { route, solid, type Side, type Stop } from "./route";

export type Offsets = Record<string, [number, number]>;

const PAD = 16, HEAD = 44;
/** Left above and below a step, for a wire to get in and out. */
const ROOM = 24;

/** Whether a step can sit `by` from its place without covering another. */
export function fits(d: Drawing, key: string, [dx, dy]: [number, number]): boolean {
  const node = d.nodes.find((n) => n.step.key === key);
  if (!node) return false;
  const [x, y] = [node.x + dx, node.y + dy];
  // nor a question
  return d.nodes.every((o) => o === node || Math.abs(o.x - x) >= d.shape.w || Math.abs(o.y - y) >= d.shape.h + ROOM)
    // nor where the flow splits or meets, which a wire has to be able to reach
    && d.wires.every((w) => [w.from ? null : w.points[0]!, w.to ? null : w.points.at(-1)!].every((p) => !p || p[0] < x - 8 || p[0] > x + d.shape.w + 8 || p[1] < y - 8 || p[1] > y + d.shape.h + 8))
    && d.frames.every(({ ask }) => !ask || ask.x >= x + d.shape.w || x >= ask.x + ask.w || ask.y >= y + d.shape.h || y >= ask.y + ask.h);
}

/** The sides that face each other, the most direct first. */
function facing(a: Placed, b: Placed): [Side, Side][] {
  const level: [Side, Side] = b.x >= a.x ? ["right", "left"] : ["left", "right"];
  const upright: [Side, Side] = b.y >= a.y ? ["bottom", "top"] : ["top", "bottom"];
  return Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? [level, upright] : [upright, level];
}

/** Which side of a step looks at a point. */
function toward(d: Drawing, n: Placed, [x, y]: Point): Side {
  const dx = x - n.x - d.shape.w / 2, dy = y - n.y - d.shape.port;
  return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "left" : "right") : dy < 0 ? "top" : "bottom";
}

export function shift(d: Drawing, offsets: Offsets): Drawing {
  const moved = new Set(d.nodes.filter((n) => offsets[n.step.key]).map((n) => n.step.key));
  if (!moved.size) return d;
  const nodes = d.nodes.map((n) => {
    const by = offsets[n.step.key];
    return by ? { ...n, x: n.x + by[0], y: n.y + by[1] } : n;
  });
  const byKey = new Map(nodes.map((n) => [n.step.key, n]));
  const taken = nodes.filter((n) => moved.has(n.step.key)).flatMap((n) => solid(d.shape, n));
  const covered = (w: Wire) => w.points.some((p, i) => i > 0 && taken.some(([l, t, r, b]) => {
    const [ax, ay] = w.points[i - 1]!;
    return Math.max(ax, p[0]) > l && Math.min(ax, p[0]) < r && Math.max(ay, p[1]) > t && Math.min(ay, p[1]) < b;
  }));
  const wires = d.wires.map((w) => {
    const touches = (w.from && moved.has(w.from)) || (w.to && moved.has(w.to));
    if (!touches && !covered(w)) return w;
    const a = w.from ? byKey.get(w.from) : undefined, b = w.to ? byKey.get(w.to) : undefined;
    const tries: [Stop, Stop][] = a && b ? facing(a, b).map(([out, into]) => [{ node: a, side: out }, { node: b, side: into }])
      : a ? [[{ node: a, side: toward(d, a, w.points.at(-1)!) }, { at: w.points.at(-1)! }]]
        : b ? [[{ at: w.points[0]! }, { node: b, side: toward(d, b, w.points[0]!) }]]
          : [[{ at: w.points[0]! }, { at: w.points.at(-1)! }]];
    for (const [from, to] of tries) {
      const points = route(d.shape, nodes, from, to);
      if (points) return { ...(w.from ? { from: w.from } : {}), ...(w.to ? { to: w.to } : {}), points };
    }
    return w;
  });
  // a frame grows to hold what was taken out of it; it never shrinks, so its own wires stay inside
  const frames = d.frames.map((f) => {
    const out = f.keys.filter((k) => moved.has(k)).map((k) => byKey.get(k)!);
    if (!out.length) return f;
    const x = Math.min(f.x, ...out.map((n) => n.x - PAD)), y = Math.min(f.y, ...out.map((n) => n.y - HEAD));
    const right = Math.max(f.x + f.w, ...out.map((n) => n.x + d.shape.w + PAD)), bottom = Math.max(f.y + f.h, ...out.map((n) => n.y + d.shape.h + PAD));
    return { ...f, x, y, w: right - x, h: bottom - y };
  });
  const xs = [...nodes.map((n) => n.x), ...frames.map((f) => f.x), ...wires.flatMap((w) => w.points.map((p) => p[0]))];
  const ys = [...nodes.map((n) => n.y), ...frames.map((f) => f.y), ...wires.flatMap((w) => w.points.map((p) => p[1]))];
  const x = Math.min(0, ...xs), y = Math.min(0, ...ys);
  const right = Math.max(d.width, ...nodes.map((n) => n.x + d.shape.w), ...frames.map((f) => f.x + f.w), ...xs);
  const bottom = Math.max(d.height, ...nodes.map((n) => n.y + d.shape.h), ...frames.map((f) => f.y + f.h), ...ys);
  return { ...d, x, y, width: right - x, height: bottom - y, nodes, frames, wires };
}
