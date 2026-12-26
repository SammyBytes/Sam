import type z from "zod";
import type { LocalAgentConfig } from "../engine/agents/agentConfig";
import { agentExecute } from "../engine/processExecutor";
import type { ExecuteOptions } from "../engine/runner/options";
import { withheldNames } from "../engine/secrets";
import type { AgentError } from "../errors";
import { err, ok, type Result } from "../result";
import type { IAgentStrategy } from "../strategies/agent/agentStrategy";
import { emptyUsage } from "../usage/usage";

export interface ProcessCall {
  agent: LocalAgentConfig;
  prompt: string;
  schema?: z.ZodTypeAny;
  /** Variables added for this call, on top of the filtered environment. */
  env?: Record<string, string>;
  options?: ExecuteOptions;
}

/** Asks a local agent once and returns its answer, with usage recorded. */
export async function askProcess(strategy: IAgentStrategy, call: ProcessCall): Promise<Result<string, AgentError>> {
  const { agent, options } = call;
  const binary = strategy.getBinaryName();
  const args = strategy.buildArgs(agent, call.prompt, call.schema);
  const result = await agentExecute(agent, binary, args, options, childEnv(strategy, agent, call.env));
  if (!result.ok) {
    const output = result.error.code === "EXECUTION_ERROR" ? result.error.stderr : "";
    // a call that failed was still paid for
    const spent = strategy.extractUsage?.(output);
    if (spent) options?.recordUsage?.(agent.name, spent);
    const budget = strategy.detectBudgetExhaustion?.(output);
    return err(budget ? budgetError(agent.name, budget.budgetUsd) : result.error);
  }

  const budget = strategy.detectBudgetExhaustion?.(result.value);
  options?.recordUsage?.(agent.name, strategy.extractUsage?.(result.value) ?? emptyUsage());
  if (budget) return err(budgetError(agent.name, budget.budgetUsd));

  return readAnswer(strategy, agent, result.value);
}

/** Changes to the inherited environment; `undefined` removes a variable. */
function childEnv(strategy: IAgentStrategy, agent: LocalAgentConfig, extra: Record<string, string> = {}): Record<string, string | undefined> {
  // an agent gets no credential of Sam's beyond the ones it signs in with
  const withheld = withheldNames(process.env, strategy.ownCredentials);
  return { ...Object.fromEntries(withheld.map((name) => [name, undefined])), ...strategy.buildEnv?.(agent), ...extra };
}

function readAnswer(strategy: IAgentStrategy, agent: LocalAgentConfig, stdout: string): Result<string, AgentError> {
  if (!strategy.extractOutput) return ok(stdout);
  try {
    return ok(strategy.extractOutput(stdout));
  } catch (error) {
    return err({
      code: "EXECUTION_ERROR",
      agentName: agent.name,
      runner: agent.runner,
      exitCode: 0,
      stderr: error instanceof Error ? error.message : String(error),
      message: `Agent '${agent.name}' produced an invalid runner response.`,
    });
  }
}

/** Clean budget error: no raw telemetry, no partial result. */
function budgetError(agentName: string, budgetUsd?: number): AgentError {
  const limit = budgetUsd !== undefined ? ` of $${budgetUsd}` : "";
  return {
    code: "BUDGET_EXHAUSTED",
    agentName,
    budgetUsd,
    retryable: false,
    message: `Agent '${agentName}' reached its budget limit${limit}. No partial result was returned and the worktree was discarded.`,
  };
}
