import type { AgentStep } from "./plan";

/** Which provider an agent card shows: its logo and color. */
export type Brand = "claude" | "opencode" | "openai" | "openrouter" | "groq" | "ollama" | "generic";

// Provider blocks are named by whoever writes the file, so the name is matched loosely; "openrouter" goes before "openai".
const PROVIDERS = ["openrouter", "openai", "groq", "ollama"] as const;

/**
 * Who runs the agent: the runner when there is one, else the provider block. A
 * provider with a name that says nothing is read from the model.
 */
export function brandOf(step: Pick<AgentStep, "runner" | "provider" | "model">): Brand {
  const model = (step.model ?? "").toLowerCase();
  const provider = (step.provider ?? "").toLowerCase();
  if (step.runner === "claude" || step.runner === "opencode") return step.runner;
  const named = PROVIDERS.find((name) => provider.includes(name));
  if (named) return named;
  if (provider.includes("anthropic") || model.includes("claude")) return "claude";
  if (/(^|\/)(gpt|chatgpt|o\d)/.test(model)) return "openai";
  return "generic";
}
