import { describe, expect, test } from "bun:test";
import { countAgentUses, findStep, flowsFromAmbiguity, parsePlan, type Plan, type Step } from "./plan";

const agent = { kind: "agent", id: "F:2:3", agent: "A", variant: "safe", schema: "S", runner: "claude", model: "sonnet" };

describe("parsePlan", () => {
  test("reads every step kind, nested", () => {
    const plan = parsePlan({
      flow: "F", agents: 1, checks: 1,
      steps: [
        agent,
        { kind: "check", id: "F:3:3", name: "tests", command: "bun test" },
        { kind: "branch", id: "F:4:3", condition: "x", then: [agent], else: [] },
        { kind: "loop", id: "F:5:3", maxRounds: "3", body: [] },
        { kind: "for", id: "F:6:3", iterator: "i", iterable: "items", parallel: true, body: [] },
      ],
    });
    expect(plan.steps.map((s) => s.kind)).toEqual(["agent", "check", "branch", "loop", "for"]);
    expect(plan.steps[0]).toMatchObject({ agent: "A", variant: "safe", model: "sonnet" });
    expect(plan.steps[4]).toMatchObject({ parallel: true });
  });

  test("treats a missing variant flag as safe only when it is not 'unsafe'", () => {
    const unsafe = parsePlan({ flow: "F", agents: 1, checks: 0, steps: [{ ...agent, variant: "unsafe" }] });
    expect(unsafe.steps[0]).toMatchObject({ variant: "unsafe" });
  });

  test.each([
    ["not an object", 42],
    ["missing flow", { agents: 0, checks: 0, steps: [] }],
    ["steps not a list", { flow: "F", agents: 0, checks: 0, steps: {} }],
    ["unknown kind", { flow: "F", agents: 0, checks: 0, steps: [{ kind: "teleport", id: "x" }] }],
    ["step without id", { flow: "F", agents: 0, checks: 0, steps: [{ kind: "check", name: "n" }] }],
  ])("rejects %s with a readable error", (_name, input) => {
    expect(() => parsePlan(input)).toThrow(/Unexpected plan from sam/);
  });
});

describe("flowsFromAmbiguity", () => {
  test("lists the flows named by sam", () => {
    const message =
      "Ambiguous entry point: found multiple public flows (A, B). Define 'flow main()' or specify one with '--flow <name>'.";
    expect(flowsFromAmbiguity(message)).toEqual(["A", "B"]);
  });
  test("returns nothing for other errors", () => {
    expect(flowsFromAmbiguity("Expected parameter name")).toEqual([]);
  });
});

test("findStep finds a step at any depth", () => {
  const plan: Plan = {
    flow: "F", agents: 1, checks: 0,
    steps: [{ kind: "loop", id: "L", maxRounds: "3", body: [{ kind: "branch", id: "B", condition: "x", then: [], else: [{ kind: "check", id: "C", name: "c" }] }] }],
  };
  expect(findStep(plan, "C")).toMatchObject({ kind: "check" });
  expect(findStep(plan, "nope")).toBeNull();
});

describe("countAgentUses", () => {
  const agent = (id: string, name: string): Step => ({ kind: "agent", id, agent: name, variant: "safe" });
  test("counts the calls of an agent everywhere, nested ones included", () => {
    const plan: Plan = { flow: "F", agents: 2, checks: 0, steps: [agent("a", "A"), { kind: "branch", id: "b", condition: "x", then: [agent("c", "A")], else: [agent("d", "B")] }, { kind: "for", id: "e", iterator: "i", iterable: "xs", parallel: false, body: [agent("f", "A")] }] };
    expect(countAgentUses(plan, "A")).toBe(3);
    expect(countAgentUses(plan, "B")).toBe(1);
    expect(countAgentUses(plan, "Z")).toBe(0);
  });
});
