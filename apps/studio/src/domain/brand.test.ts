import { expect, test } from "bun:test";
import { brandOf } from "./brand";

test.each([
  [{ runner: "claude" }, "claude"],
  [{ runner: "opencode", model: "anthropic/claude-sonnet-4" }, "opencode"],
  [{ provider: "anthropic", model: "claude-opus-5-5" }, "claude"],
  [{ provider: "openai", model: "gpt-5" }, "openai"],
  [{ provider: "azure", model: "gpt-4o" }, "openai"],
  [{ provider: "router", model: "openai/o3-mini" }, "openai"],
  [{ provider: "myOpenAI" }, "openai"],
  [{ runner: "opencode", model: "opencode/deepseek-v4.1-flash-free" }, "opencode"],
  [{ runner: "mock" }, "generic"],
  [{ provider: "Groq", model: "openai/gpt-oss-20b" }, "groq"],
  [{ provider: "OpenRouter", model: "openai/gpt-5" }, "openrouter"],
  [{ provider: "Ollama", model: "llama3.2" }, "ollama"],
  [{ provider: "Custom", model: "my-model" }, "generic"],
  [{}, "generic"],
] as const)("%j is %s", (step, expected) => {
  expect(brandOf(step)).toBe(expected);
});
