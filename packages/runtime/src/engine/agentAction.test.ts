import { expect, test } from "bun:test";
import { executeRunner } from "./agentAction";
import type { LocalAgentConfig } from "./agents/agentConfig";

test("rejects a model outside allowedModels before running the binary", async () => {
  const agent: LocalAgentConfig = {
    name: "AllowedModelReviewer",
    runner: "mock",
    workspace: ".",
    model: "opus",
    allowedModels: "sonnet, haiku",
  };

  const result = await executeRunner(agent, "hello");

  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("MODEL_NOT_ALLOWED");
    if (result.error.code === "MODEL_NOT_ALLOWED") {
      expect(result.error.allowedModels).toEqual(["sonnet", "haiku"]);
    }
  }
});
