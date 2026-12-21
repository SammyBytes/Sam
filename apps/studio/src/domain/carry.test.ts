import { describe, expect, test } from "bun:test";
import { carrySpots, type Cell } from "./carry";
import type { Plan, Step } from "./plan";

const agent = (id: string, name = id): Step => ({ kind: "agent", id, agent: name, variant: "safe" }) as Step;
const plan = (steps: Step[]): Plan => ({ flow: "F", agents: 0, checks: 0, steps });
const cell: Cell = (col, row) => ({ x: row * 100, y: col * 100 });

describe("carrying positions across a change", () => {
  test("nothing changed: nothing to do", () => {
    const p = plan([agent("a"), agent("b")]);
    expect(carrySpots({ oldPlan: p, newPlan: p, spots: {}, direction: "down", cell })).toBeNull();
  });

  test("a step added in the middle: the others keep their place, the new one goes where it was asked", () => {
    const old = plan([agent("a", "A"), agent("b", "B")]);
    const next = plan([agent("a2", "A"), agent("n", "N"), agent("b2", "B")]);
    const out = carrySpots({ oldPlan: old, newPlan: next, spots: { "0": { x: 500, y: 40 } }, direction: "down", cell, expected: { x: 300, y: 300 } })!;
    expect(out["0"]).toEqual({ x: 500, y: 40 }); // A kept its moved place
    expect(out["1"]).toEqual({ x: 300, y: 300 }); // N where asked
    expect(out["2"]).toEqual({ x: 0, y: 200 }); // B where the automatic layout had it before (col 2), not pushed down
    expect(out.start).toEqual({ x: 0, y: 0 });
  });

  test("a new step with no place asked goes next to the card before it", () => {
    const old = plan([agent("a", "A")]);
    const next = plan([agent("a", "A"), agent("n", "N")]);
    const out = carrySpots({ oldPlan: old, newPlan: next, spots: { "0": { x: 700, y: 700 } }, direction: "down", cell })!;
    expect(out["1"]).toEqual({ x: 700, y: 800 });
  });

  test("a new step slides sideways when the spot in the line is taken", () => {
    const old = plan([agent("a", "A"), agent("b", "B")]);
    const next = plan([agent("a", "A"), agent("n", "N"), agent("b", "B")]);
    const out = carrySpots({ oldPlan: old, newPlan: next, spots: { "0": { x: 0, y: 100 }, "1": { x: 0, y: 200 } }, direction: "down", cell })!;
    expect(out["1"]).toEqual({ x: 100, y: 200 });
    expect(out["2"]).toEqual({ x: 0, y: 200 });
  });

  test("a step removed: its place goes and the others keep theirs", () => {
    const old = plan([agent("a", "A"), agent("b", "B"), agent("c", "C")]);
    const next = plan([agent("a", "A"), agent("c", "C")]);
    const out = carrySpots({ oldPlan: old, newPlan: next, spots: { "0": { x: 1, y: 1 }, "1": { x: 2, y: 2 }, "2": { x: 3, y: 3 } }, direction: "down", cell })!;
    expect(out["0"]).toEqual({ x: 1, y: 1 });
    expect(out["1"]).toEqual({ x: 3, y: 3 });
    expect(Object.keys(out).sort()).toEqual(["0", "1", "start"]);
  });

  test("identical neighbours: the new one is the one nobody had", () => {
    const old = plan([agent("a", "A")]);
    const next = plan([agent("a", "A"), agent("b", "A")]);
    const out = carrySpots({ oldPlan: old, newPlan: next, spots: { "0": { x: 9, y: 9 } }, direction: "down", cell, expected: { x: 50, y: 60 } })!;
    expect(out["0"]).toEqual({ x: 9, y: 9 });
    expect(out["1"]).toEqual({ x: 50, y: 60 });
  });
});
