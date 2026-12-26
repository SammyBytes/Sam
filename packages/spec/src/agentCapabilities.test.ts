import { describe, expect, test } from "bun:test";
import { PROVIDER_CAPABILITIES, RUNNER_CAPABILITIES } from "./agentCapabilities";
import { AgentRunner, RUNNER_PROFILES, type AgentRunnerKind } from "./runners";

const runners = Object.values(AgentRunner) as AgentRunnerKind[];

describe("agent capabilities", () => {
  test("a runner limits turns and budget exactly when the language lets a program ask it to", () => {
    for (const runner of runners) {
      const accepts = (property: string) => RUNNER_PROFILES[runner].properties.includes(property);
      expect([runner, accepts("max_turns")]).toEqual([runner, RUNNER_CAPABILITIES[runner].turnLimit !== "none"]);
      expect([runner, accepts("max_budget_usd")]).toEqual([runner, RUNNER_CAPABILITIES[runner].budgetUsd !== "none"]);
    }
  });

  test("a runner that accepts permissions enforces read-only, and writes only in a copy", () => {
    for (const runner of runners.filter((r) => RUNNER_PROFILES[r].properties.includes("permissions"))) {
      // OpenCode's writers keep a shell, so their copy is not a guarantee
      const writes = runner === "opencode" ? "advisory" : "enforced";
      expect([runner, RUNNER_CAPABILITIES[runner].readOnly, RUNNER_CAPABILITIES[runner].writeInCopy]).toEqual([runner, "enforced", writes]);
    }
  });

  test("an HTTP provider can only answer", () => {
    for (const capabilities of Object.values(PROVIDER_CAPABILITIES)) {
      expect(capabilities).toMatchObject({ readOnly: "enforced", writeInCopy: "none", tools: "enforced" });
    }
  });
});
