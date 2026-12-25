import { publishEnv, withheldNames } from "./secrets";
import type { RetryInfo } from "./../events";
import type { AgentActivity } from "../strategies/agent/agentStrategy";
import type z from "zod";
import fs from "node:fs";
import type { AgentError } from "../errors";
import { err, ok } from "../result";
import type { Result } from "../result";
import type { IAgentStrategy } from "../strategies/agent/agentStrategy";
import { AntigravityStrategy } from "../strategies/agent/antigravityStrategy";
import { ClaudeStrategy } from "../strategies/agent/claudeStrategy";
import { MockStrategy } from "../strategies/agent/mockStrategy";
import { OpenCodeStrategy } from "../strategies/agent/opencodeStrategy";
import type { AgentConfig, LocalAgentConfig } from "./agents/agentConfig";
import { agentExecute } from "./processExecutor";
import type { IProviderStrategy } from "../strategies/provider/providerStrategy";
import { OpenAICompatibleStrategy } from "../strategies/provider/openaiCompatibleStrategy";
import type { ProviderConfig } from "./provider/providerConfig";
import { providerExecute } from "./httpExecutor";
import type {
  CapabilityConfig,
  ForgeCapabilityConfig,
  ForgeSessionInfo,
  VcsCapabilityConfig,
} from "./capabilities";
import { createWorktreeManager } from "./worktree/worktreeManager";
import type { SharedTurn, SharedWorktrees } from "./worktree/sharedWorktree";
import { checkWriteScope, validateWriteScope } from "./worktree/writeScope";
import type { DirectoryCopies } from "./worktree/directoryCopies";
import { resolveGithubAppEnv } from "./github/githubAppAuth";
import { runCheck } from "../builtins/check";
import { publishVcs } from "./publish/publishVcs";
import { emptyUsage, type RunnerUsage } from "../usage/usage";
import type { RunnerSupervisor } from "./runnerSupervisor";

/** Hard limit applied to each `verify` command. */
const VERIFY_TIMEOUT_MS = 300_000;

/** Per-call host options for a runner execution. */
export interface ExecuteOptions {
  signal?: AbortSignal;
  /** Injected HTTP client for forge operations; defaults to global `fetch`. */
  forgeFetch?: typeof fetch;
  /** Injected forge API base URL; defaults to the provider endpoint. */
  forgeApiBaseUrl?: string;
  /** Reports one completed runner call to the run-scoped collector. */
  recordUsage?: (agentName: string, usage: RunnerUsage) => void;
  /** Bounds and tracks local runner processes. */
  supervisor?: RunnerSupervisor;
  /** Reports a failed HTTP attempt that is about to be retried. */
  onRetry?: (info: RetryInfo) => void;
  /** Receives what a local agent does while it runs, when its tool can say it. */
  onActivity?: (activity: AgentActivity) => void;
  /** The run's shared worktrees, for `vcs { share: run }`. */
  shared?: SharedWorktrees;
  directories?: DirectoryCopies;
}

const strategyRegistry = new Map<string, IAgentStrategy>([
  ["mock", new MockStrategy()],
  ["opencode", new OpenCodeStrategy()],
  ["claude", new ClaudeStrategy()],
  ["antigravity", new AntigravityStrategy()],
]);

const providerStrategyRegistry = new Map<string, IProviderStrategy>([
  ["openai-compatible", new OpenAICompatibleStrategy()],
]);

export async function executeRunner(
  agent: LocalAgentConfig,
  inputPrompt: string,
  schema?: z.ZodTypeAny,
  options?: ExecuteOptions,
  capabilities: CapabilityConfig[] = [],
): Promise<Result<string, AgentError>> {
  const held: { turn?: SharedTurn } = {};
  try {
    return await runInWorkspace(held, agent, inputPrompt, schema, options, capabilities);
  } finally {
    // however the call ended, the next agent must get its turn; a turn already closed ignores this
    held.turn?.finish(false);
  }
}

async function runInWorkspace(
  held: { turn?: SharedTurn },
  agent: LocalAgentConfig,
  inputPrompt: string,
  schema: z.ZodTypeAny | undefined,
  options: ExecuteOptions | undefined,
  capabilities: CapabilityConfig[],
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
  const forge = capabilities.find(
    (capability): capability is ForgeCapabilityConfig =>
      capability.kind === "forge",
  );
  if (vcs && vcs.provider !== "git" && vcs.provider !== "directory") {
    return err({
      code: "CAPABILITY_ERROR",
      agentName: agent.name,
      capability: vcs.name,
      message: `vcs provider '${vcs.provider}' is not supported by agent '${agent.name}'.`,
    });
  }

  const publish = vcs?.publish ?? "none";
  if (publish !== "none") {
    if (vcs?.mode !== "worktree") {
      return err({
        code: "CAPABILITY_ERROR",
        agentName: agent.name,
        capability: vcs?.name ?? "vcs",
        message: `vcs '${vcs?.name ?? "vcs"}' uses 'publish: ${publish}', which requires 'mode: worktree'.`,
      });
    }
    if (publish === "pr" && !forge) {
      return err({
        code: "CAPABILITY_MISSING",
        agentName: agent.name,
        capability: "forge",
        message: `vcs '${vcs.name}' uses 'publish: pr', but agent '${agent.name}' has no forge capability.`,
      });
    }
    if (publish === "pr" && forge?.provider !== "github") {
      return err({
        code: "CAPABILITY_ERROR",
        agentName: agent.name,
        capability: forge?.name ?? "forge",
        message: `forge provider '${forge?.provider}' is not supported by agent '${agent.name}'.`,
      });
    }
  }

  // `share: run` takes a turn on the run's one worktree; otherwise the agent gets its own
  let turn: SharedTurn | undefined;
  if (vcs?.share === "run" && vcs.mode === "worktree") {
    const copies = vcs.provider === "directory" ? options?.directories : options?.shared;
    if (!copies) {
      return err({ code: "CAPABILITY_ERROR", agentName: agent.name, capability: vcs.name, message: `vcs '${vcs.name}' uses 'share: run', which needs a runtime.` });
    }
    const got = await copies.turn(agent.name, agent.workspace, { root: vcs.root, base: vcs.base, writes: Boolean(agent.allowWrites) });
    if (!got.ok) return got;
    turn = held.turn = got.value;
  }
  // without `share: run` a directory copy would have nothing to tell what it holds
  if (vcs?.provider === "directory" && !turn) {
    return err({ code: "CAPABILITY_ERROR", agentName: agent.name, capability: vcs.name, message: `vcs '${vcs.name}' uses 'provider: directory', which requires 'share: run'.` });
  }
  const worktreeManager = createWorktreeManager(
    agent,
    options?.signal,
    vcs?.mode === "worktree" && !turn
      ? { mode: "worktree", root: vcs.root, base: vcs.base }
      : {},
  );
  const worktreeResult = await worktreeManager.prepare();
  if (!worktreeResult.ok) {
    return worktreeResult;
  }
  const session = turn ?? worktreeResult.value ?? undefined;
  const vcsInfo = session
    ? { path: session.worktreePath, branch: session.branch }
    : undefined;
  const effectiveAgent: LocalAgentConfig = turn
    ? { ...agent, workspace: turn.workspace }
    : worktreeResult.value
      ? { ...agent, workspace: worktreeResult.value.worktreePath }
      : agent;

  const shouldKeep = (
    outcome: "pre-run" | "agent-failure" | "post-agent-failure" | "success",
  ): boolean => {
    const keepPolicy = vcs?.keep ?? "on-success";
    return outcome === "success" || outcome === "post-agent-failure"
      ? keepPolicy !== "never"
      : keepPolicy === "always";
  };

  /**
   * Applies the `keep` policy on failure and reports the worktree only when it
   * still exists. A teardown error never hides the original failure.
   */
  const teardownError = (
    error: AgentError,
    outcome: "pre-run" | "agent-failure" | "post-agent-failure",
  ): AgentError => {
    turn?.finish(false);
    const keep = shouldKeep(outcome);
    const disposed = worktreeManager.dispose(keep);
    if (!disposed.ok) return error;

    const kept = vcsInfo ? fs.existsSync(vcsInfo.path) : false;
    const enriched = {
      ...error,
    } as AgentError & { worktree?: { path: string; branch: string } };
    if (kept && vcsInfo) {
      enriched.worktree = { path: vcsInfo.path, branch: vcsInfo.branch };
    } else {
      delete enriched.worktree;
    }
    return enriched;
  };

  /** Applies the `keep` policy on success and reports the final `vcs` state. */
  const teardownSuccess = <T>(
    value: T,
    forge?: ForgeSessionInfo,
  ): Result<T, AgentError> => {
    turn?.finish(true);
    const keep = shouldKeep("success");
    worktreeManager.dispose(keep);
    if (!vcsInfo) return ok(value, { forge });
    return ok(value, {
      vcs: { ...vcsInfo, kept: fs.existsSync(vcsInfo.path) },
      forge,
    });
  };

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
      return err(
        teardownError(
          {
            code: "MODEL_NOT_ALLOWED",
            agentName: effectiveAgent.name,
            model: effectiveAgent.model,
            allowedModels: allowed,
            message: `Model '${effectiveAgent.model}' is not in allowed_models (${allowed.join(", ")}) for agent '${effectiveAgent.name}'.`,
          },
          "pre-run",
        ),
      );
    }
  }

  const binary = strategy.getBinaryName();
  const show = options?.onActivity;
  const read = show && strategy.activity?.bind(strategy);
  const built = strategy.buildArgs(effectiveAgent, inputPrompt, schema);
  const args = read && strategy.streamArgs ? strategy.streamArgs(built) : built;

  const usesGithubApp =
    publish === "pr" &&
    forge !== undefined &&
    (forge.auth === undefined ||
      forge.auth === "auto" ||
      forge.auth === "app");
  const githubEnv: Result<Record<string, string> | null, AgentError> =
    usesGithubApp
      ? await resolveGithubAppEnv(process.env, {
          cwd: effectiveAgent.workspace,
        })
      : ok(null);
  if (!githubEnv.ok) {
    return err(
      teardownError(
        {
          ...githubEnv.error,
          agentName: githubEnv.error.agentName ?? agent.name,
        },
        "pre-run",
      ),
    );
  }

  const envOverrides: Record<string, string | undefined> = {
    // an agent gets no credential of Sam's beyond the ones it signs in with
    ...Object.fromEntries(withheldNames(process.env, strategy.ownCredentials).map((name) => [name, undefined])),
    ...strategy.buildEnv?.(),
    ...(githubEnv.value ?? {}),
  };

  if (publish === "pr" && forge?.auth === "app" && !githubEnv.value) {
    return err(
      teardownError(
        {
          code: "CAPABILITY_ERROR",
          agentName: agent.name,
          capability: forge.name,
          message: `forge '${forge.name}' uses 'auth: app', but SAM_GITHUB_APP_* is not configured for agent '${agent.name}'.`,
        },
        "pre-run",
      ),
    );
  }

  const runPublish = async (
    output: string,
  ): Promise<Result<{ forge?: ForgeSessionInfo }, AgentError>> => {
    if (!vcs || !worktreeResult.value || publish === "none") {
      return ok({});
    }

    return publishVcs({
      agentName: agent.name,
      vcs,
      forge,
      session: worktreeResult.value,
      output,
      env: publishEnv(process.env, githubEnv.value ?? {}),
      appAuth: Boolean(githubEnv.value),
      signal: options?.signal,
      fetchImpl: options?.forgeFetch,
      apiBaseUrl: options?.forgeApiBaseUrl,
    });
  };

  const result = await agentExecute(
    effectiveAgent,
    binary,
    args,
    read ? { ...options, onLine: (line: string) => read(line).forEach(show) } : options,
    envOverrides,
  );

  if (!result.ok) {
    const budget =
      result.error.code === "EXECUTION_ERROR"
        ? strategy.detectBudgetExhaustion?.(result.error.stderr)
        : undefined;
    return err(
      teardownError(
        budget ? budgetError(agent.name, budget.budgetUsd) : result.error,
        "agent-failure",
      ),
    );
  }

  const budget = strategy.detectBudgetExhaustion?.(result.value);
  options?.recordUsage?.(
    agent.name,
    strategy.extractUsage?.(result.value) ?? emptyUsage(),
  );
  if (budget) {
    return err(
      teardownError(budgetError(agent.name, budget.budgetUsd), "agent-failure"),
    );
  }

  const enforceWriteScope = (): Result<void, AgentError> => {
    if (!effectiveAgent.allowWrites) return ok(undefined);
    if (!session) {
      return err({
        code: "WRITE_SCOPE_CHECK_FAILED",
        agentName: agent.name,
        workspace: effectiveAgent.workspace,
        message: `Agent '${agent.name}' allows writes but is not running in an isolated worktree.`,
      });
    }
    const allowed = effectiveAgent.allowPaths ?? "";
    let scope;
    try {
      scope = turn?.changedPaths
        ? checkWriteScope(effectiveAgent.name, turn.changedPaths(), allowed)
        : validateWriteScope(effectiveAgent.name, effectiveAgent.workspace, allowed, session.baseCommit);
    } catch (error) {
      scope = err({ code: "WRITE_SCOPE_CHECK_FAILED" as const, agentName: agent.name, workspace: effectiveAgent.workspace, message: `Could not inspect changes in '${effectiveAgent.workspace}': ${error instanceof Error ? error.message : String(error)}` });
    }
    return scope.ok ? ok(undefined) : scope;
  };

  if (!strategy.extractOutput) {
    const scope = enforceWriteScope();
    if (!scope.ok) {
      return err(teardownError(scope.error, "agent-failure"));
    }
    const verification = await runVerification();
    if (!verification.ok) {
      return err(teardownError(verification.error, "post-agent-failure"));
    }
    const published = await runPublish(result.value);
    if (!published.ok) {
      return err(teardownError(published.error, "post-agent-failure"));
    }
    return teardownSuccess(result.value, published.value.forge);
  }

  try {
    const output = strategy.extractOutput(result.value);
    const scope = enforceWriteScope();
    if (!scope.ok) {
      return err(teardownError(scope.error, "agent-failure"));
    }
    const verification = await runVerification();
    if (!verification.ok) {
      return err(teardownError(verification.error, "post-agent-failure"));
    }
    const published = await runPublish(output);
    if (!published.ok) {
      return err(teardownError(published.error, "post-agent-failure"));
    }
    return teardownSuccess(output, published.value.forge);
  } catch (error) {
    return err(
      teardownError(
        {
          code: "EXECUTION_ERROR",
          agentName: agent.name,
          runner: agent.runner,
          exitCode: 0,
          stderr: error instanceof Error ? error.message : String(error),
          message: `Agent '${agent.name}' produced an invalid runner response.`,
        },
        "agent-failure",
      ),
    );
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
  options?: ExecuteOptions,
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
  return providerExecute(
    provider,
    agent,
    strategy,
    spec,
    undefined,
    options?.recordUsage,
    options?.onRetry,
  );
}
