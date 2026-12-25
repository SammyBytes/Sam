// The shapes of the tree: tapered wood and scattered foliage. Pure, so the drawing only places them.
export type Point = { x: number; y: number };

export type Curve = [Point, Point, Point, Point];

export const at = (p: Point[], t: number): Point => {
  const u = 1 - t;
  const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: p.reduce((sum, q, i) => sum + q.x * k[i]!, 0), y: p.reduce((sum, q, i) => sum + q.y * k[i]!, 0) };
};

const n = (v: number) => Math.round(v * 10) / 10;

/** The outline of a line that is `from` half-wide at its start and `to` at its end. */
export const outline = (spine: Point[], half: (k: number) => number): string => {
  const left: string[] = [], right: string[] = [];
  spine.forEach((p, i) => {
    const a = spine[Math.max(0, i - 1)]!, b = spine[Math.min(spine.length - 1, i + 1)]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const w = half(spine.length > 1 ? i / (spine.length - 1) : 0);
    const dx = (-(b.y - a.y) / length) * w, dy = ((b.x - a.x) / length) * w;
    left.push(`${n(p.x + dx)} ${n(p.y + dy)}`);
    right.unshift(`${n(p.x - dx)} ${n(p.y - dy)}`);
  });
  return `M${[...left, ...right].join("L")}Z`;
};

/** Where along a branch that only climbs it passes the height `y`, from 0 to 1. */
export const reaching = (curve: Curve, y: number): number => {
  let low = 0, high = 1;
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (at(curve, middle).y > y) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
};

/** A curved branch, drawn only as far as it has `grown` (0 to 1). */
export const branch = (curve: [Point, Point, Point, Point], from: number, to: number, grown = 1): string =>
  outline(Array.from({ length: 17 }, (_, i) => at(curve, (i / 16) * grown)), (k) => from + (to - from) * k);

export type Blade = { x: number; y: number; turn: number; size: number };

/** Leaves around a point, always the same for the same name. */
export function foliage(name: string, count: number, rx: number, ry: number): Blade[] {
  let seed = [...name].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + random();
    const far = 0.35 + random() * 0.65;
    return {
      x: n(Math.cos(angle) * rx * far),
      y: n(Math.sin(angle) * ry * far),
      turn: Math.round((angle * 180) / Math.PI + (random() - 0.5) * 60),
      size: n(0.65 + random() * 0.55),
    };
  });
}
