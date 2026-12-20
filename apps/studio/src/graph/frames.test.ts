import { expect, test } from "bun:test";
import { layoutPlan } from "../domain/layout";
import type { Plan, Step } from "../domain/plan";
import { frameRect } from "./frames";
import { CARD, cellPosition } from "./metrics";
import type { Direction } from "../domain/direction";

const agent = (id: string): Step => ({ kind: "agent", id, agent: id, variant: "safe" });
const plan = (steps: Step[]): Plan => ({ flow: "F", agents: 0, checks: 0, steps });
const DIRECTIONS: Direction[] = ["down", "right"];
const inside = (r: { x: number; y: number; width: number; height: number }, col: number, row: number, d: Direction) => {
  const p = cellPosition(col, row, d);
  return p.x >= r.x && p.x + CARD <= r.x + r.width && p.y >= r.y && p.y + CARD <= r.y + r.height;
};

test.each(DIRECTIONS)("%s: the frame encloses the loop card and every card of its body, and nothing after it", (d) => {
  const g = layoutPlan(plan([
    { kind: "loop", id: "l", maxRounds: "3", body: [agent("a"), agent("b")] },
    agent("after"),
  ]));
  const rect = frameRect(g.groups[0]!, g, d);
  for (const id of ["l", "a", "b"]) {
    const n = g.nodes.find((x) => x.id === id)!;
    expect(inside(rect, n.col, n.row, d)).toBe(true);
  }
  const after = g.nodes.find((x) => x.id === "after")!;
  expect(inside(rect, after.col, after.row, d)).toBe(false);
});

test.each(DIRECTIONS)("%s: an outer frame is strictly larger than the frame inside it", (d) => {
  const g = layoutPlan(plan([
    { kind: "loop", id: "outer", maxRounds: "2", body: [
      { kind: "for", id: "inner", iterator: "i", iterable: "xs", parallel: false, body: [agent("a")] },
    ] },
  ]));
  const [inner, outer] = [g.groups.find((x) => x.id === "inner")!, g.groups.find((x) => x.id === "outer")!];
  const [ri, ro] = [frameRect(inner, g, d), frameRect(outer, g, d)];
  expect(ro.x).toBeLessThan(ri.x);
  expect(ro.y).toBeLessThan(ri.y);
  expect(ro.x + ro.width).toBeGreaterThan(ri.x + ri.width);
  expect(ro.y + ro.height).toBeGreaterThan(ri.y + ri.height);
});
