import type z from "zod";
import type { AgentError } from "../errors";
import { err, ok } from "../result";
import type { Result } from "../result";
import type { IAgentStrategy } from "../strategies/agent/agentStrategy";
import { ClaudeStrategy } from "../strategies/agent/claudeStrategy";
import { MockStrategy } from "../strategies/agent/mockStrategy";
import { OpenCodeStrategy } from "../strategies/agent/opencodeStrategy";
import type { AgentConfig, LocalAgentConfig } from "./agents/agentConfig";
import { agentExecute } from "./processExecutor";
import type { IProviderStrategy } from "../strategies/provider/providerStrategy";
import { OpenAICompatibleStrategy } from "../strategies/provider/openaiCompatibleStrategy";
import type { ProviderConfig } from "./provider/providerConfig";
import { providerExecute } from "./httpExecutor";
import type { Runtime } from "../types";
import type {
  CapabilityConfig,
  VcsCapabilityConfig,
} from "./capabilities";
import { createWorktreeManager } from "./worktree/worktreeManager";
import { validateWriteScope } from "./worktree/writeScope";
import { resolveGithubAppEnv } from "./github/githubAppAuth";
import { runCheck } from "../builtins/check";

/** Hard limit applied to each `verify` command. */
const VERIFY_TIMEOUT_MS = 300_000;

const strategyRegistry = new Map<string, IAgentStrategy>([
  ["mock", new MockStrategy()],
  ["opencode", new OpenCodeStrategy()],
  ["claude", new ClaudeStrategy()],
]);

const providerStrategyRegistry = new Map<string, IProviderStrategy>([
  ["openai-compatible", new OpenAICompatibleStrategy()],
]);

export async function executeRunner(
  agent: LocalAgentConfig,
  inputPrompt: string,
  schema?: z.ZodTypeAny,
  options?: { signal?: AbortSignal },
  capabilities: CapabilityConfig[] = [],
): Promise<Result<string, AgentError>> {
  const strategy = strategyRegistry.get(agent.runner);
  if (!strategy) {
    return err({
      code: "RUNNER_NOT_SUPPORTED",
      agentName: agent.name,
      runner: agent.runner,
      message: `Runner '${agent.runner}' is not supported.`,
    });
  }

  const vcs = capabilities.find(
    (capability): capability is VcsCapabilityConfig =>
      capability.kind === "vcs",
  );
  if (vcs && vcs.provider !== "git") {
    return err({
      code: "CAPABILITY_ERROR",
      agentName: agent.name,
      capability: vcs.name,
      message: `vcs provider '${vcs.provider}' is not supported by agent '${agent.name}'.`,
    });
  }
  if (vcs && vcs.publish !== undefined && vcs.publish !== "none") {
    return err({
      code: "CAPABILITY_ERROR",
      agentName: agent.name,
      capability: vcs.name,
      message: `vcs publish '${vcs.publish}' is not implemented by agent '${agent.name}'.`,
    });
  }

  const worktreeManager = createWorktreeManager(
    agent,
    options?.signal,
    vcs?.mode === "worktree"
      ? { mode: "worktree", root: vcs.root, base: vcs.base }
      : {},
  );
  const worktreeResult = await worktreeManager.prepare();
  if (!worktreeResult.ok) {
    return worktreeResult;
  }
  const vcsInfo = worktreeResult.value
    ? {
        path: worktreeResult.value.worktreePath,
        branch: worktreeResult.value.branch,
      }
    : undefined;
  const effectiveAgent: LocalAgentConfig = worktreeResult.value
    ? { ...agent, workspace: worktreeResult.value.worktreePath }
    : agent;

  const runVerification = async (): Promise<Result<void, AgentError>> => {
    if (!vcs?.verify || vcs.verify.length === 0) return ok(undefined);

    for (const command of vcs.verify) {
      const check = await runCheck(
        {
          command,
          cwd: effectiveAgent.workspace,
          timeoutMs: VERIFY_TIMEOUT_MS,
        },
        { signal: options?.signal },
      );
      if (check.ok) continue;

      return err({
        code: "CAPABILITY_ERROR",
        agentName: agent.name,
        capability: vcs.name,
        outcome: "rejected",
        command,
        exit_code: check.exit_code,
        output_tail: check.output_tail,
        worktree: vcsInfo,
        message: `Verification failed before publish: '${command}' exited with code ${check.exit_code}.`,
      });
    }

    return ok(undefined);
  };

  if (effectiveAgent.allowedModels !== undefined && effectiveAgent.model) {
    const allowed = effectiveAgent.allowedModels
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (!allowed.includes(effectiveAgent.model)) {
      worktreeManager.dispose(false);
      return err({
        code: "MODEL_NOT_ALLOWED",
        agentName: effectiveAgent.name,
        model: effectiveAgent.model,
        allowedModels: allowed,
        message: `Model '${effectiveAgent.model}' is not in allowed_models (${allowed.join(", ")}) for agent '${effectiveAgent.name}'.`,
      });
    }
  }

  const binary = strategy.getBinaryName();
  const args = strategy.buildArgs(effectiveAgent, inputPrompt, schema);

  const githubEnv = await resolveGithubAppEnv(process.env, {
    cwd: effectiveAgent.workspace,
  });
  if (!githubEnv.ok) {
    worktreeManager.dispose(false);
    return err({
      ...githubEnv.error,
      agentName: githubEnv.error.agentName ?? agent.name,
    });
  }

  const envOverrides: Record<string, string | undefined> = {
    ...strategy.buildEnv?.(),
    ...(githubEnv.value ?? {}),
  };

  const result = await agentExecute(
    effectiveAgent,
    binary,
    args,
    options,
    envOverrides,
  );

  if (!result.ok) {
    const budget =
      result.error.code === "EXECUTION_ERROR"
        ? strategy.detectBudgetExhaustion?.(result.error.stderr)
        : undefined;
    worktreeManager.dispose(false);
    return budget ? err(budgetError(agent.name, budget.budgetUsd)) : result;
  }

  const budget = strategy.detectBudgetExhaustion?.(result.value);
  if (budget) {
    worktreeManager.dispose(false);
    return err(budgetError(agent.name, budget.budgetUsd));
  }

  const enforceWriteScope = (): Result<void, AgentError> => {
    if (!effectiveAgent.allowWrites) return ok(undefined);
    if (!worktreeResult.value) {
      return err({
        code: "WRITE_SCOPE_CHECK_FAILED",
        agentName: agent.name,
        workspace: effectiveAgent.workspace,
        message: `Agent '${agent.name}' allows writes but is not running in an isolated worktree.`,
      });
    }
    const scope = validateWriteScope(
      effectiveAgent.name,
      effectiveAgent.workspace,
      effectiveAgent.allowPaths ?? "",
      worktreeResult.value.baseCommit,
    );
    return scope.ok ? ok(undefined) : scope;
  };

  if (!strategy.extractOutput) {
    const scope = enforceWriteScope();
    if (!scope.ok) {
      worktreeManager.dispose(false);
      return scope;
    }
    const verification = await runVerification();
    if (!verification.ok) {
      worktreeManager.dispose(true);
      return verification;
    }
    worktreeManager.dispose(true);
    return ok(result.value, { vcs: vcsInfo });
  }

  try {
    const output = strategy.extractOutput(result.value);
    const scope = enforceWriteScope();
    if (!scope.ok) {
      worktreeManager.dispose(false);
      return scope;
    }
    const verification = await runVerification();
    if (!verification.ok) {
      worktreeManager.dispose(true);
      return verification;
    }
    worktreeManager.dispose(true);
    return ok(output, { vcs: vcsInfo });
  } catch (error) {
    worktreeManager.dispose(false);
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

export async function executeAgent(
  agent: AgentConfig,
  providerMap: Map<string, ProviderConfig>,
  inputPrompt: string,
  schema?: z.ZodTypeAny,
  options?: { signal?: AbortSignal },
  capabilityMap: Map<string, CapabilityConfig> = new Map(),
): Promise<Result<string, AgentError>> {
  if (
    agent.maxInputChars !== undefined &&
    inputPrompt.length > agent.maxInputChars
  ) {
    return err({
      code: "INPUT_TOO_LARGE",
      agentName: agent.name,
      runner: "runner" in agent ? agent.runner : undefined,
      providerName: "provider" in agent ? agent.provider : undefined,
      message: `Input prompt length (${inputPrompt.length} chars) exceeds max_input_chars (${agent.maxInputChars}) for agent '${agent.name}'.`,
      retryable: false,
    });
  }

  if ("runner" in agent) {
    const resolved: CapabilityConfig[] = [];
    for (const name of agent.capabilities ?? []) {
      const capability = capabilityMap.get(name);
      if (!capability) {
        return err({
          code: "CAPABILITY_MISSING",
          agentName: agent.name,
          capability: name,
          message: `Agent '${agent.name}' references capability '${name}', but it was not registered with the runtime.`,
        });
      }
      resolved.push(capability);
    }
    return executeRunner(agent, inputPrompt, schema, options, resolved);
  }

  const provider = providerMap.get(agent.provider);
  if (!provider) {
    return err({
      code: "PROVIDER_NOT_FOUND",
      agentName: agent.name,
      providerName: agent.provider,
      message: `Provider '${agent.provider}' referenced by agent '${agent.name}' was not found.`,
    });
  }

  const strategy = providerStrategyRegistry.get(provider.protocol);
  if (!strategy) {
    return err({
      code: "PROVIDER_NOT_SUPPORTED",
      agentName: agent.name,
      protocol: provider.protocol,
      message: `Protocol '${provider.protocol}' is not supported.`,
    });
  }

  const spec = strategy.buildRequest(
    provider,
    agent,
    inputPrompt,
    schema,
    options,
  );
  return providerExecute(provider, agent, strategy, spec);
}
