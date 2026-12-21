import { describe, expect, test } from "bun:test";
import { cardAt } from "./locate";
import type { Plan, Step } from "./plan";

// Lines: 1 provider · 2 close · 3 schema · 4 close · 5 agent · 6 close · 7 flow
const source = [
  'provider P { api_key: env("K") }', // 1
  "// the agent below",              // 2
  "schema S {",                      // 3
  "  ok: boolean",                   // 4
  "}",                               // 5
  "agent A {",                       // 6
  '  provider: P, model: "m",',      // 7
  "  system_prompt: \"x\"",          // 8
  "}",                               // 9
  "agent Idle { runner: mock }",     // 10
  "flow F() {",                      // 11
  "  use A<S>(1)",                   // 12
  "}",                               // 13
].join("\n");

const agent = (id: string, name: string, extra: Partial<Step> = {}): Step => ({ kind: "agent", id, agent: name, variant: "safe", ...extra }) as Step;
const plan: Plan = {
  flow: "F",
  agents: 2,
  checks: 0,
  steps: [
    { kind: "loop", id: "F:11:3", maxRounds: "2", body: [agent("F:12:7", "A", { provider: "P", schema: "S" })] },
  ],
};

describe("cardAt", () => {
  test("the step written on that line", () => {
    expect(cardAt(source, plan, 12)).toBe("F:12:7");
    expect(cardAt(source, plan, 11)).toBe("F:11:3");
  });
  test("a line inside an agent block goes to the first card that calls it", () => {
    expect(cardAt(source, plan, 6)).toBe("F:12:7");
    expect(cardAt(source, plan, 8)).toBe("F:12:7");
  });
  test("a line in a provider or schema goes to the first card that uses it", () => {
    expect(cardAt(source, plan, 1)).toBe("F:12:7");
    expect(cardAt(source, plan, 4)).toBe("F:12:7");
  });
  test("nothing for an agent the flow never calls, or for a line outside any block", () => {
    expect(cardAt(source, plan, 10)).toBeNull();
    expect(cardAt(source, plan, 2)).toBeNull();
    expect(cardAt("", plan, 5)).toBeNull();
  });
});
