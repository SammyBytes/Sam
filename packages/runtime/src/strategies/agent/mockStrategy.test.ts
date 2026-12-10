import { expect, test } from "bun:test";
import { z } from "zod";
import { MockStrategy } from "./mockStrategy";
import type { AgentConfig } from "../../engine/agents/agentConfig";

const strategy = new MockStrategy();
const agent = { name: "Reviewer", runner: "mock" } as AgentConfig;

test("picks the first enum value for every enum field", () => {
  const schema = z.object({
    verdict: z.enum(["code_bug", "test_wrong"]),
    approved: z.boolean(),
    reason: z.string(),
  });

  const args = strategy.buildArgs(agent, "review", schema);
  // `buildArgs` embeds a JSON string as a JS string literal, so decode twice.
  const payload = JSON.parse(
    JSON.parse(args[1]!.replace(/^console\.log\(|\)$/g, "")),
  );

  expect(payload).toEqual({
    verdict: "code_bug",
    approved: false,
    reason: "mock_reason",
  });
});
