// A wire the person has said where to leave from and reach: level and upright pieces that go round every step.
import { CELL, type Placed, type Point } from "./layout";

export const SIDES = ["left", "top", "right", "bottom"] as const;
export type Side = (typeof SIDES)[number];

const mid = CELL.w / 2;
/** How far a wire goes straight out of a step before it may turn, and keeps from one it passes. */
const OUT = 16, CLEAR = 6, TURN = 48;
/** Below its title: the square's lower side has the name under it. */
const UNDER = CELL.h - 8;

type Rect = [number, number, number, number];
const solid = ({ x, y }: Placed): Rect[] => [
  [x + mid - CELL.half - CLEAR, y - CLEAR, x + mid + CELL.half + CLEAR, y + CELL.half * 2 + CLEAR],
  [x - 2, y + CELL.half * 2 + 2, x + CELL.w + 2, y + UNDER - 2],
];

/** Where a wire touches a step on one side, and the point straight out from there. */
function ends({ x, y }: Placed, side: Side): [Point, Point] {
  const port: Point = side === "left" ? [x + mid - CELL.half, y + CELL.half] : side === "right" ? [x + mid + CELL.half, y + CELL.half] : side === "top" ? [x + mid, y] : [x + mid, y + UNDER];
  const [dx, dy] = side === "left" ? [-1, 0] : side === "right" ? [1, 0] : side === "top" ? [0, -1] : [0, 1];
  return [port, [port[0] + dx! * OUT, port[1] + dy! * OUT]];
}

/** The shortest way with few turns, over the lines that run beside the steps. `null` when there is none. */
export function route(nodes: Placed[], from: Placed, out: Side, to: Placed, into: Side): Point[] | null {
  const walls = nodes.flatMap(solid);
  const [start, first] = ends(from, out);
  const [finish, final] = ends(to, into);
  const lines = (axis: 0 | 1) => [...new Set([first[axis], final[axis], ...walls.flatMap((r) => [r[axis] - OUT / 2, r[axis + 2]! + OUT / 2])])].sort((a, b) => a - b);
  const xs = lines(0), ys = lines(1);
  const blocked = (x: number, y: number) => walls.some(([l, t, r, b]) => x > l && x < r && y > t && y < b);
  // a heap of [cost, x, y, heading], heading 0 level and 1 upright
  type State = { cost: number; i: number; j: number; way: number; before?: State };
  const queue: State[] = [{ cost: 0, i: xs.indexOf(first[0]), j: ys.indexOf(first[1]), way: out === "left" || out === "right" ? 0 : 1 }];
  const push = (s: State) => {
    queue.push(s);
    for (let at = queue.length - 1; at > 0;) {
      const up = (at - 1) >> 1;
      if (queue[up]!.cost <= queue[at]!.cost) break;
      [queue[up], queue[at]] = [queue[at]!, queue[up]!];
      at = up;
    }
  };
  const pop = (): State => {
    const top = queue[0]!, end = queue.pop()!;
    if (queue.length) {
      queue[0] = end;
      for (let at = 0;;) {
        const a = at * 2 + 1, b = a + 1;
        let low = at;
        if (a < queue.length && queue[a]!.cost < queue[low]!.cost) low = a;
        if (b < queue.length && queue[b]!.cost < queue[low]!.cost) low = b;
        if (low === at) break;
        [queue[low], queue[at]] = [queue[at]!, queue[low]!];
        at = low;
      }
    }
    return top;
  };
  const best = new Map<number, number>();
  const goal = { i: xs.indexOf(final[0]), j: ys.indexOf(final[1]) };
  while (queue.length) {
    const s = pop();
    if (s.i === goal.i && s.j === goal.j) {
      const path: Point[] = [finish];
      for (let at: State | undefined = s; at; at = at.before) path.push([xs[at.i]!, ys[at.j]!]);
      path.push(start);
      path.reverse();
      // only the corners are kept
      return path.filter((p, i) => i === 0 || i === path.length - 1 || !((path[i - 1]![0] === p[0] && p[0] === path[i + 1]![0]) || (path[i - 1]![1] === p[1] && p[1] === path[i + 1]![1])));
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const i = s.i + di, j = s.j + dj;
      if (i < 0 || j < 0 || i >= xs.length || j >= ys.length) continue;
      const x = xs[i]!, y = ys[j]!;
      if (blocked(x, y) || blocked((x + xs[s.i]!) / 2, (y + ys[s.j]!) / 2)) continue;
      const way = di ? 0 : 1;
      const cost = s.cost + Math.abs(x - xs[s.i]!) + Math.abs(y - ys[s.j]!) + (way === s.way ? 0 : TURN);
      const key = (j * xs.length + i) * 2 + way;
      if (cost >= (best.get(key) ?? Infinity)) continue;
      best.set(key, cost);
      push({ cost, i, j, way, before: s });
    }
  }
  return null;
}
