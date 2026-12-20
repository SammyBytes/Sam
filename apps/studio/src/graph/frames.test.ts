import { expect, test } from "bun:test";
import { layoutPlan } from "../domain/layout";
import type { Plan, Step } from "../domain/plan";
import { frameRect } from "./frames";
import { CARD, PITCH_X, PITCH_Y } from "./metrics";

const agent = (id: string): Step => ({ kind: "agent", id, agent: id, variant: "safe" });
const plan = (steps: Step[]): Plan => ({ flow: "F", agents: 0, checks: 0, steps });
const inside = (r: { x: number; y: number; width: number; height: number }, col: number, row: number) =>
  col * PITCH_X >= r.x && col * PITCH_X + CARD <= r.x + r.width && row * PITCH_Y >= r.y && row * PITCH_Y + CARD <= r.y + r.height;

test("the frame encloses the loop card and every card of its body, and nothing after it", () => {
  const g = layoutPlan(plan([
    { kind: "loop", id: "l", maxRounds: "3", body: [agent("a"), agent("b")] },
    agent("after"),
  ]));
  const rect = frameRect(g.groups[0]!, g);
  for (const id of ["l", "a", "b"]) {
    const n = g.nodes.find((x) => x.id === id)!;
    expect(inside(rect, n.col, n.row)).toBe(true);
  }
  const after = g.nodes.find((x) => x.id === "after")!;
  expect(inside(rect, after.col, after.row)).toBe(false);
});

test("an outer frame is strictly larger than the frame inside it", () => {
  const g = layoutPlan(plan([
    { kind: "loop", id: "outer", maxRounds: "2", body: [
      { kind: "for", id: "inner", iterator: "i", iterable: "xs", parallel: false, body: [agent("a")] },
    ] },
  ]));
  const [inner, outer] = [g.groups.find((x) => x.id === "inner")!, g.groups.find((x) => x.id === "outer")!];
  const [ri, ro] = [frameRect(inner, g), frameRect(outer, g)];
  expect(ro.x).toBeLessThan(ri.x);
  expect(ro.y).toBeLessThan(ri.y);
  expect(ro.x + ro.width).toBeGreaterThan(ri.x + ri.width);
  expect(ro.y + ro.height).toBeGreaterThan(ri.y + ri.height);
});
