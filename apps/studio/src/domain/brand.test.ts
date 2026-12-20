import { expect, test } from "bun:test";
import { brandOf } from "./brand";

test.each([
  [{ runner: "claude" }, "claude"],
  [{ runner: "opencode", model: "anthropic/claude-sonnet-4" }, "claude"],
  [{ provider: "anthropic", model: "claude-opus-5-5" }, "claude"],
  [{ provider: "openai", model: "gpt-5" }, "openai"],
  [{ provider: "azure", model: "gpt-4o" }, "openai"],
  [{ provider: "router", model: "openai/o3-mini" }, "openai"],
  [{ provider: "myOpenAI" }, "openai"],
  [{ runner: "opencode", model: "opencode/deepseek-v4.1-flash-free" }, "generic"],
  [{ runner: "mock" }, "generic"],
  [{ provider: "groq", model: "llama-3.3-70b" }, "generic"],
  [{}, "generic"],
] as const)("%j is %s", (step, expected) => {
  expect(brandOf(step)).toBe(expected);
});
