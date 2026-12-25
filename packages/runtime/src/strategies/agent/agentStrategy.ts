import type { z } from "zod";
import type { AgentConfig } from "../../engine/agents/agentConfig";
import type { RunnerUsage } from "../../usage/usage";
/** One thing a running agent did or wrote, for a host to show while it works. */
export interface AgentActivity {
  kind: "text" | "thinking" | "tool";
  text: string;
}

export interface IAgentStrategy {
  /** The same arguments, asking for one line per step as it happens. */
  streamArgs?(args: string[]): string[];
  /** What one line of stdout says the agent is doing; nothing when it says nothing worth showing. */
  activity?(line: string): AgentActivity[];
  /**
   * Builds the arguments for the agent based on the provided properties.
   * @param agent The agent configuration.
   * @param inputPrompt The input prompt for the agent.
   * @param schema An optional Zod schema to validate the properties against.
   * @returns An array of strings representing the arguments for the agent.
   */
  buildArgs(
    agent: AgentConfig,
    inputPrompt: string,
    schema?: z.ZodTypeAny,
  ): string[];
  /**
   * Gets the binary name for the agent.
   * @returns The binary name as a string.
   */
  getBinaryName(): string;
  /**
   * Variables this runner signs in with. It receives them even when the program
   * also uses them as a provider key.
   */
  readonly ownCredentials?: readonly string[];
  /**
   * Optionally normalizes raw stdout before Sam parses it as JSON. Strategies
   * that use an envelope output format (for example Claude Code's JSON mode)
   * implement this to return the model's actual answer.
   */
  extractOutput?(rawStdout: string): string;
  /**
   * Extracts token and cost usage from the runner's raw stdout.
   *
   * @returns Normalized usage, or `undefined` when the runner does not report
   * it. Sam never invents token counts.
   */
  extractUsage?(rawStdout: string): RunnerUsage | undefined;
  /**
   * Detects a budget-exhaustion report in raw stdout or stderr.
   *
   * @returns The budget in USD when the runner reports it, otherwise an empty
   * object. `undefined` means the output is not a budget error.
   */
  detectBudgetExhaustion?(rawOutput: string): { budgetUsd?: number } | undefined;
  /**
   * Optional environment overrides for the spawned process. A key set to
   * `undefined` is removed from the inherited environment.
   */
  buildEnv?(): Record<string, string | undefined>;
}
