import type z from "zod";
import type { AgentError } from "../errors";
import type { RetryInfo } from "../events";
import type { DataGuard } from "../privacy/guard";
import { shield } from "../privacy/shield";
import { err, ok, type Result } from "../result";
import type { UseOptions } from "../types";
import { executeAgent } from "./agentAction";
import type { AgentConfig } from "./agents/agentConfig";
import type { CapabilityConfig } from "./capabilities";
import type { ProviderConfig } from "./provider/providerConfig";
import type { Recorder } from "./recorder";
import type { createTokenBudget } from "./tokenBudget";

/** What every agent call of one runtime shares. */
export interface AgentHost {
  agents: Map<string, AgentConfig>;
  providers: Map<string, ProviderConfig>;
  capabilities: Map<string, CapabilityConfig>;
  budget: ReturnType<typeof createTokenBudget>;
  guard: DataGuard;
  watchPolicy?: () => () => string | undefined;
  /** `[store] allow_grants = false`. */
  grantsRefused?: boolean;
  recorder: Recorder;
  /** Handed to the executor on every call. */
  execution: Omit<NonNullable<Parameters<typeof executeAgent>[4]>, "signal" | "onRetry" | "protect">;
}

/** One agent call: budget, data protection, the runner itself and its record. */
export function createAgentRun(host: AgentHost) {
  return async (agentName: string, inputPrompt: string, schema: z.ZodTypeAny | undefined, options?: UseOptions): Promise<Result<string, AgentError>> => {
    const asked = host.agents.get(agentName);
    if (!asked) {
      return err<AgentError>({ code: "AGENT_NOT_FOUND", agentName, message: `Agent ${agentName} not found.` });
    }
    const reads = options?.reads;
    if (reads && host.grantsRefused) {
      return err<AgentError>({ code: "DATA_PROTECTION_FAILED", agentName, message: `Agent '${agentName}' was not called: sam.toml does not allow 'reads' ([store] allow_grants).` });
    }
    const turn = host.budget.before(asked);
    if (!turn.ok) return err(turn.error);
    const safe = await shield(host.guard, turn.agent, inputPrompt, reads);
    if (!safe.ok) return err(safe.error);
    const { agent, prompt } = safe.value;

    const started = Date.now();
    const protect = async (text: string) => {
      const again = await shield(host.guard, agent, text, reads);
      return again.ok ? ok(again.value.prompt) : err(again.error);
    };
    const retries: Promise<void>[] = [];
    const onRetry = (info: RetryInfo) => {
      retries.push(host.recorder.retry({ agent: agent.name }, info.attempt, info.reason));
      options?.onRetry?.(info);
    };
    const changedSince = host.watchPolicy?.();
    const execution = { ...host.execution, signal: options?.signal, onRetry, protect };
    const result = await executeAgent(agent, host.providers, prompt, schema, execution, host.capabilities);
    host.budget.after(agent);
    await Promise.all(retries);
    await host.recorder.agent({ agent, input: prompt, reads, schema, result, durationMs: Date.now() - started });
    // the run keeps the policy it loaded, but the next one would take what the agent wrote
    const changed = changedSince?.();
    if (changed) {
      return err<AgentError>({ code: "POLICY_CHANGED", agentName, message: `${changed} was written while this agent ran. Review it before running again.` });
    }
    return result;
  };
}
