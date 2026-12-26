import { AgentRunner, type AgentRunnerKind } from "./runners";
import { ProviderProtocol, type ProviderProtocolKind } from "./protocols";

/**
 * How strongly something is guaranteed.
 *
 * - `enforced`: the agent or Sam makes it impossible to do otherwise.
 * - `advisory`: the agent is asked to, and may not comply.
 * - `none`: not available.
 *
 * @remarks
 * A security property may only rely on `enforced`; see
 * `docs/proposals/adapters.md`.
 */
export type Level = "enforced" | "advisory" | "none";

export interface AgentCapabilities {
  /** `validated`: the answer is only checked by Sam after the fact. */
  readonly structuredOutput: "native" | "validated";
  readonly readOnly: Level;
  readonly writeInCopy: Level;
  readonly networkOff: Level;
  /** Restricting the agent to a listed set of tools. */
  readonly tools: Level;
  readonly turnLimit: Level;
  readonly budgetUsd: Level;
  readonly usage: "reported" | "none";
}

/** A model behind HTTP can only answer: it has no files, tools or network of its own. */
const ANSWERS_ONLY = { readOnly: "enforced", writeInCopy: "none", networkOff: "enforced", tools: "enforced" } as const;

export const RUNNER_CAPABILITIES: Readonly<Record<AgentRunnerKind, AgentCapabilities>> = {
  [AgentRunner.CLAUDE]: { structuredOutput: "native", readOnly: "enforced", writeInCopy: "enforced", networkOff: "none", tools: "advisory", turnLimit: "enforced", budgetUsd: "enforced", usage: "reported" },
  [AgentRunner.ANTIGRAVITY]: { structuredOutput: "native", readOnly: "enforced", writeInCopy: "enforced", networkOff: "advisory", tools: "none", turnLimit: "none", budgetUsd: "none", usage: "reported" },
  // a writer keeps whatever its own configuration allows, a shell included: the copy does not contain that
  [AgentRunner.OPENCODE]: { structuredOutput: "validated", readOnly: "enforced", writeInCopy: "advisory", networkOff: "none", tools: "none", turnLimit: "none", budgetUsd: "none", usage: "reported" },
  [AgentRunner.MOCK]: { structuredOutput: "native", ...ANSWERS_ONLY, turnLimit: "none", budgetUsd: "none", usage: "none" },
};

const HTTP: AgentCapabilities = { structuredOutput: "validated", ...ANSWERS_ONLY, turnLimit: "none", budgetUsd: "none", usage: "reported" };

export const PROVIDER_CAPABILITIES: Readonly<Record<ProviderProtocolKind, AgentCapabilities>> = {
  [ProviderProtocol.OPENAI]: HTTP,
  [ProviderProtocol.ANTHROPIC]: HTTP,
};
