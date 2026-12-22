import { describe, expect, test } from "bun:test";
import { layoutPlan } from "./layout";
import type { Plan, Step } from "./plan";

const agent = (id: string, extra: Partial<Step> = {}): Step =>
  ({ kind: "agent", id, agent: id, variant: "safe", ...extra }) as Step;
const plan = (steps: Step[]): Plan => ({ flow: "F", agents: 0, checks: 0, steps });
const at = (g: ReturnType<typeof layoutPlan>, id: string) => g.nodes.find((n) => n.id === id)!;
const edges = (g: ReturnType<typeof layoutPlan>) => g.edges.map((e) => `${e.source}>${e.target}${e.label ? `:${e.label}` : ""}`);

describe("layoutPlan", () => {
  test("an empty flow is just the start card", () => {
    const g = layoutPlan(plan([]));
    expect(g.nodes).toHaveLength(1);
    expect(g.edges).toEqual([]);
  });

  test("steps run left to right on one row", () => {
    const g = layoutPlan(plan([agent("a"), agent("b")]));
    expect(g.nodes.map((n) => [n.id, n.col, n.row])).toEqual([["start", 0, 0], ["a", 1, 0], ["b", 2, 0]]);
    expect(edges(g)).toEqual(["start>a", "a>b"]);
  });

  test("a branch stacks then above else and both rejoin at the next step", () => {
    const g = layoutPlan(plan([
      { kind: "branch", id: "if", condition: "x", then: [agent("t")], else: [agent("e1"), agent("e2")] },
      agent("after"),
    ]));
    expect([at(g, "t").col, at(g, "t").row]).toEqual([2, 0]);
    expect([at(g, "e1").col, at(g, "e1").row]).toEqual([2, 1]);
    expect(at(g, "e2").col).toBe(3);
    expect(at(g, "after").col).toBe(4);
    expect(edges(g)).toEqual(expect.arrayContaining(["if>t:then", "if>e1:else", "t>after", "e2>after"]));
  });

  test("an empty side of a branch skips straight to the next step", () => {
    const g = layoutPlan(plan([
      { kind: "branch", id: "if", condition: "x", then: [agent("t")], else: [] },
      agent("after"),
    ]));
    expect(edges(g)).toEqual(expect.arrayContaining(["if>after", "t>after"]));
    // The straight line leaves from the false output, since that side has nothing of its own.
    expect(g.edges.find((e) => e.id === "if->after")?.out).toBe("else");
  });

  test("an empty branch does not duplicate its edge", () => {
    const g = layoutPlan(plan([
      { kind: "branch", id: "if", condition: "x", then: [], else: [] },
      agent("after"),
    ]));
    expect(edges(g).filter((e) => e === "if>after")).toHaveLength(1);
  });

  test("the row after a tall branch does not overlap its lanes", () => {
    const g = layoutPlan(plan([
      { kind: "branch", id: "a", condition: "x", then: [agent("t1")], else: [agent("e1")] },
      { kind: "branch", id: "b", condition: "y", then: [agent("t2")], else: [agent("e2")] },
    ]));
    const cells = g.nodes.map((n) => `${n.col},${n.row}`);
    expect(new Set(cells).size).toBe(cells.length);
  });

  test("loops and for-each put the body after the card and can be skipped", () => {
    const g = layoutPlan(plan([
      { kind: "for", id: "f", iterator: "i", iterable: "xs", parallel: true, body: [agent("w")] },
      { kind: "loop", id: "l", maxRounds: "3", body: [] },
    ]));
    expect(at(g, "w").col).toBe(2);
    expect(at(g, "f").detail).toBe("i in xs (parallel)");
    expect(at(g, "l").detail).toBe("up to 3 rounds");
    expect(edges(g)).toEqual(expect.arrayContaining(["f>w:each", "f>l", "w>l"]));
  });

  test("agents carry a brand and checks do not", () => {
    const g = layoutPlan(plan([agent("c", { runner: "claude" } as Partial<Step>), { kind: "check", id: "k", name: "tests" }]));
    expect(at(g, "c").brand).toBe("claude");
    expect(at(g, "k").brand).toBeUndefined();
  });

  test("every edge connects existing cards and ids are unique", () => {
    const g = layoutPlan(plan([
      { kind: "branch", id: "if", condition: "x", then: [agent("t")], else: [agent("e")] },
      { kind: "for", id: "f", iterator: "i", iterable: "xs", parallel: false, body: [agent("w")] },
    ]));
    const ids = new Set(g.nodes.map((n) => n.id));
    expect(ids.size).toBe(g.nodes.length);
    for (const e of g.edges) {
      expect(ids.has(e.source)).toBe(true);
      expect(ids.has(e.target)).toBe(true);
    }
  });

  test("a loop and a for group their body so it can be drawn as one frame", () => {
    const g = layoutPlan(plan([
      { kind: "loop", id: "l", maxRounds: "3", body: [agent("a"), { kind: "check", id: "k", name: "t" }] },
      agent("after"),
    ]));
    expect(g.groups).toEqual([{ id: "l", kind: "loop", members: ["a", "k"], ends: ["k"], level: 0 }]);
    expect(g.groups[0]!.members).not.toContain("after");
  });

  test("a branch inside a loop body belongs to the group, lanes included", () => {
    const g = layoutPlan(plan([
      { kind: "for", id: "f", iterator: "i", iterable: "xs", parallel: false, body: [
        { kind: "branch", id: "if", condition: "x", then: [agent("t")], else: [agent("e")] },
      ] },
    ]));
    expect(g.groups[0]!.members.sort()).toEqual(["e", "if", "t"]);
  });

  test("nested loops give nested groups, the outer one a higher level", () => {
    const g = layoutPlan(plan([
      { kind: "loop", id: "outer", maxRounds: "2", body: [
        { kind: "for", id: "inner", iterator: "i", iterable: "xs", parallel: false, body: [agent("a")] },
      ] },
    ]));
    const byId = Object.fromEntries(g.groups.map((x) => [x.id, x]));
    expect(byId.inner).toEqual({ id: "inner", kind: "for", members: ["a"], ends: ["a"], level: 0 });
    expect(byId.outer).toMatchObject({ level: 1 });
    expect(byId.outer!.members.sort()).toEqual(["a", "inner"]);
  });

  test("a group ends where the body can end, branch lanes included", () => {
    const g = layoutPlan(plan([
      { kind: "loop", id: "l", maxRounds: "3", body: [
        { kind: "branch", id: "if", condition: "x", then: [agent("t")], else: [agent("e")] },
      ] },
    ]));
    expect(g.groups[0]!.ends.sort()).toEqual(["e", "t"]);
  });

  test("a loop with an empty body has no group", () => {
    expect(layoutPlan(plan([{ kind: "loop", id: "l", maxRounds: "3", body: [] }])).groups).toEqual([]);
  });

  test("with slots, empty branches and bodies get a place to add a step, hanging off their card", () => {
    const g = layoutPlan(plan([{ kind: "branch", id: "if", condition: "x", then: [], else: [agent("e")] }, { kind: "loop", id: "lp", maxRounds: "3", body: [] }, agent("after")]), { slots: true });
    expect(g.nodes.filter((n) => n.kind === "slot").map((n) => n.id)).toEqual(["if#then", "lp#body"]);
    expect(edges(g)).toEqual(expect.arrayContaining(["if>if#then:then", "lp>lp#body:repeat", "if>lp", "lp>after"]));
    expect(g.groups.map((x) => [x.id, x.members])).toEqual([["lp", ["lp#body"]]]);
  });

  test("without slots an empty branch has no card", () => {
    const g = layoutPlan(plan([{ kind: "loop", id: "lp", maxRounds: "3", body: [] }]));
    expect(g.nodes.some((n) => n.kind === "slot")).toBe(false);
    expect(g.groups).toEqual([]);
  });
});
