import type { AgentStep } from "./plan";

/** Which logo an agent card shows. */
export type Brand = "claude" | "openai" | "generic";

/**
 * Picks a brand from what the plan says about an agent: the Claude runner or a
 * Claude model is Claude; an OpenAI provider or a GPT/o-series model is OpenAI.
 */
export function brandOf(step: Pick<AgentStep, "runner" | "provider" | "model">): Brand {
  const model = (step.model ?? "").toLowerCase();
  const provider = (step.provider ?? "").toLowerCase();
  if (step.runner === "claude" || model.includes("claude")) return "claude";
  if (provider.includes("openai") || /(^|\/)(gpt|chatgpt|o\d)/.test(model)) return "openai";
  return "generic";
}
