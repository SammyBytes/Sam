import type { z } from "zod";
import type { AgentConfig } from "../../engine/agents/agentConfig";
export interface IAgentStrategy {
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
   * Optionally normalizes raw stdout before Sam parses it as JSON. Strategies
   * that use an envelope output format (for example Claude Code's JSON mode)
   * implement this to return the model's actual answer.
   */
  extractOutput?(rawStdout: string): string;
  /**
   * Optional environment overrides for the spawned process. A key set to
   * `undefined` is removed from the inherited environment.
   */
  buildEnv?(): Record<string, string | undefined>;
}
