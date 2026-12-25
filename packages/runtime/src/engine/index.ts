import type z from "zod";
import type { AgentError } from "../errors";
import {
  err,
  type Result,
  ok,
  type ParallelResult,
  type WorkerOutcome,
} from "../result";
import type { Runtime, UseOptions } from "../types";
import { readWorkspaceFile } from "../builtins/file";
import { executeAgent } from "./agentAction";
import type { AgentConfig } from "./agents/agentConfig";
import type { CapabilityConfig } from "./capabilities";
import { DirectoryCopies } from "./worktree/directoryCopies";
import { SharedWorktrees } from "./worktree/sharedWorktree";
import { parallelExecute } from "./parallelExecutor";
import { createTokenBudget, type TokenNotice } from "./tokenBudget";
import type { ProviderConfig } from "./provider/providerConfig";
import {
  createUsageCollector,
  type FlowUsageReport,
  type UsageCollector,
} from "../usage/usage";
import {
  createRunnerSupervisor,
  type RunnerSupervisor,
  type RunnerSupervisorOptions,
} from "./runnerSupervisor";
import { protectSecrets } from "./secrets";
import { createApiClient } from "../api/client";
import { fingerprint, type AuditEntry, type AuditLog } from "../audit/log";
import type { ApiRequest } from "../api/request";
import type { ApiDefinition } from "../api/types";
import { createApprove, type Approve, type Approver } from "../approval/approval";
import type { ApiCallRecord } from "../api/types";
import { createDataGuard } from "../privacy/guard";
import type { Protector } from "../privacy/protector";
import { shield } from "../privacy/shield";

/** Host options shared by every builtin in a runtime instance. */
export interface RuntimeOptions {
  /** Absolute directory used to resolve `file("...")` paths. */
  workspace?: string;
  /** Injected HTTP client for forge operations; defaults to global `fetch`. */
  forgeFetch?: typeof fetch;
  /** Injected forge API base URL; defaults to the provider endpoint. */
  forgeApiBaseUrl?: string;
  /**
   * Collector shared by this runtime instance. Hosts that run several flows
   * can pass their own collector and reset it between runs.
   */
  usage?: UsageCollector;
  /**
   * Once the run has used this many tokens (every kind, as reported), no further agent is started. The call that
   * crosses it finishes: no runner says what it spent before it is done. Calls already running side by side go on.
   */
  tokenLimit?: number;
  /** At `tokenLimit`: start nothing else (default), or go on and say so on every call. */
  onTokenLimit?: "stop" | "warn";
  /** Told about limits: close to one, reached, handed over, gone past. Printed to stderr when omitted. */
  onNotice?: (notice: TokenNotice) => void;
  /**
   * Supervisor shared by this runtime instance. When omitted, the runtime
   * creates one from {@link RuntimeOptions.runnerSupervisorOptions}.
   */
  runnerSupervisor?: RunnerSupervisor;
  /** Configuration for the supervisor the runtime creates on its own. */
  runnerSupervisorOptions?: RunnerSupervisorOptions;
  /** Hosts `call` may reach (`[api] allowed_hosts`). Every host when omitted. */
  apiAllowedHosts?: readonly string[];
  /** Records every agent call, `api` call and approval. */
  audit?: AuditLog;
  /** Who answers `approve`, as the audit record names them. */
  approverName?: string;
  /** Answers `approve`. Without one, every question is denied. */
  approver?: Approver;
  /** Ask before every `api` call that writes, whatever the program says (`[approval] required`). */
  requireApproval?: boolean;
  /** The operator's tool that sees every text bound for a model. */
  protector?: Protector;
  /** Told about each `call` that was sent. */
  onApiCall?: (record: ApiCallRecord) => void;
}

export function createRuntime(
  agents: AgentConfig[],
  providers: ProviderConfig[] = [],
  runtimeOptions: RuntimeOptions = {},
  capabilities: CapabilityConfig[] = [],
): Runtime {
  protectSecrets(providers.map((p) => p.apiKey));
  const agentMap = new Map(agents.map((a) => [a.name, a]));
  const providerMap = new Map(providers.map((p) => [p.name, p]));
  const capabilityMap = new Map(
    capabilities.map((capability) => [capability.name, capability]),
  );
  const usageCollector = runtimeOptions.usage ?? createUsageCollector();
  const recordUsage = (agentName: string, usage: Parameters<UsageCollector["record"]>[1]) =>
    usageCollector.record(agentName, usage);
  const shared = new SharedWorktrees();
  const directories = new DirectoryCopies();
  const ownsRunnerSupervisor = !runtimeOptions.runnerSupervisor;
  const runnerSupervisor =
    runtimeOptions.runnerSupervisor ??
    createRunnerSupervisor(runtimeOptions.runnerSupervisorOptions);

  const budget = createTokenBudget({
    agents: agentMap,
    usage: usageCollector,
    limit: runtimeOptions.tokenLimit,
    onLimit: runtimeOptions.onTokenLimit,
    notify: runtimeOptions.onNotice ?? ((notice) => console.warn(`sam: ${notice.message}`)),
  });

  const guard = createDataGuard(runtimeOptions.protector);
  const { audit } = runtimeOptions;
  const ask = createApprove(runtimeOptions.approver);

  /** Stored content gets the same protection as what a model receives. */
  const forRecord = async (value: unknown): Promise<string> => {
    const safe = await guard.outbound(typeof value === "string" ? value : (JSON.stringify(value) ?? ""));
    return safe.ok ? safe.value : "[withheld: the data protector failed]";
  };

  /** Marked values that first appear in an answer must be known before it is stored. */
  const learnAnswer = async (schema: z.ZodTypeAny | undefined, answer: string): Promise<void> => {
    if (!schema) return;
    try {
      const parsed = await schema.safeParseAsync(parseAnswer(answer));
      if (parsed.success) guard.learn(schema, guard.restore(parsed.data));
    } catch {
      // not JSON: `use` reports it
    }
  };
  const approve: Approve = async (message, data, options) => {
    const answer = await ask(message, data, options);
    await audit?.record({
      kind: "approval",
      message,
      approved: answer.ok,
      by: runtimeOptions.approverName,
      dataHash: fingerprint(data),
      ...(audit.content ? { data: await forRecord(data) } : {}),
    });
    return answer;
  };
  const send = createApiClient({
    allowedHosts: runtimeOptions.apiAllowedHosts,
    onCall: runtimeOptions.onApiCall,
    confirm: runtimeOptions.requireApproval ? confirmWrites(approve) : undefined,
  });

  /** One agent call: budget, data protection, the runner itself and its record. */
  const runAgent = async (agentName: string, inputPrompt: string, schema: z.ZodTypeAny | undefined, options?: UseOptions) => {
    const asked = agentMap.get(agentName);
    if (!asked) {
      return err<AgentError>({ code: "AGENT_NOT_FOUND", agentName, message: `Agent ${agentName} not found.` });
    }
    const turn = budget.before(asked);
    if (!turn.ok) return err(turn.error);
    const safe = await shield(guard, turn.agent, inputPrompt);
    if (!safe.ok) return err(safe.error);
    const agent = safe.value.agent;

    const started = Date.now();
    const result = await executeAgent(
      agent,
      providerMap,
      safe.value.prompt,
      schema,
      {
        signal: options?.signal,
        forgeFetch: runtimeOptions.forgeFetch,
        forgeApiBaseUrl: runtimeOptions.forgeApiBaseUrl,
        recordUsage,
        supervisor: runnerSupervisor,
        onRetry: options?.onRetry,
        shared,
        directories,
      },
      capabilityMap,
    );
    budget.after(agent);
    if (audit) {
      const durationMs = Date.now() - started;
      let output: string | undefined;
      if (audit.content && result.ok) {
        await learnAnswer(schema, result.value);
        output = await forRecord(result.value);
      }
      const content = audit.content ? { input: safe.value.prompt, ...(output === undefined ? {} : { output }) } : {};
      await audit.record({ ...agentEntry(agent, safe.value.prompt, result, durationMs), ...content });
    }
    return result;
  };

  return {
    approve,

    async call(api, args, options) {
      const result = await send(api, args, options);
      if (result.ok) guard.learn(api.returns, result.value);
      await audit?.record({
        kind: "api",
        api: api.name,
        method: api.method,
        ok: result.ok,
        ...(result.ok ? { outputHash: fingerprint(result.value) } : { error: result.error.code }),
        inputHash: fingerprint(args),
        ...(audit.content ? { input: await forRecord(args) } : {}),
      });
      return result;
    },

    async use<TSchema>(
      agentName: string,
      inputPrompt: string,
      schema: z.ZodType<TSchema>,
      options?: UseOptions,
    ): Promise<Result<TSchema, AgentError>> {
      const result = await runAgent(agentName, inputPrompt, schema, options);
      if (!result.ok) {
        return result;
      }

      let parsedJson: unknown;
      try {
        parsedJson = parseAnswer(result.value);
      } catch (jsonError) {
        return err({
          code: "PARSE_ERROR",
          agentName,
          rawOutput: result.value,
          message: `Failed to parse JSON output from agent '${agentName}': ${jsonError instanceof Error ? jsonError.message : String(jsonError)}`,
        });
      }

      const parseResult = await schema.safeParseAsync(parsedJson);
      if (!parseResult.success) {
        return err({
          code: "VALIDATION_ERROR",
          agentName,
          rawOutput: result.value,
          issues: parseResult.error.issues,
          message: `Output from agent '${agentName}' failed schema validation.`,
        });
      }
      const data = guard.restore(parseResult.data);
      guard.learn(schema, data);
      return ok(data, {
        vcs: result.vcs,
        forge: result.forge,
      });
    },

    async useUnsafe(
      agentName: string,
      inputPrompt: string,
      options?: UseOptions,
    ): Promise<Result<string, AgentError>> {
      const result = await runAgent(agentName, inputPrompt, undefined, options);
      return result.ok ? { ...result, value: guard.restore(result.value) } : result;
    },

    async file(path: string): Promise<string> {
      return readWorkspaceFile(path, runtimeOptions.workspace);
    },

    getUsageReport(): FlowUsageReport {
      return usageCollector.report();
    },

    resetUsage(): void {
      usageCollector.reset();
    },

    dispose(): void {
      shared.dispose();
      directories.dispose();
      if (ownsRunnerSupervisor) runnerSupervisor.dispose();
    },

    mark(): void {},

    mapParallel: function <TInput, TOutput>(
      iterable: Iterable<TInput>,
      options: {
        parallel: number;
        ordered?: boolean;
        signal?: AbortSignal;
        node?: string;
      },
      workerFn: (
        item: TInput,
        signal: AbortSignal,
      ) => Promise<WorkerOutcome<TOutput>>,
    ): Promise<ParallelResult<TOutput>> {
      return parallelExecute(iterable, options, workerFn);
    },
  };
}

/** The JSON of an answer, with or without a code fence. */
function parseAnswer(answer: string): unknown {
  return JSON.parse(answer.replace(/^```json\s*|\s*```$/g, "").trim());
}

/** What the record keeps of one agent call: who, with what reach, and the hashes of what went in and out. */
function agentEntry(agent: AgentConfig, input: string, result: Result<string, AgentError>, durationMs: number): AuditEntry {
  const local = "runner" in agent ? agent : undefined;
  return {
    kind: "agent",
    agent: agent.name,
    model: agent.model,
    ...(local ? { runner: local.runner, permissionMode: local.permissionMode, allowedTools: local.allowedTools } : { provider: (agent as { provider: string }).provider }),
    ok: result.ok,
    ...(result.ok ? { outputHash: fingerprint(result.value) } : { error: result.error.code }),
    inputHash: fingerprint(input),
    durationMs,
  };
}

/** Shows where a write goes and what it carries. Headers hold the token, so they stay out. */
function confirmWrites(approve: Approve) {
  return async (api: ApiDefinition, request: ApiRequest, signal?: AbortSignal): Promise<boolean> => {
    const body = request.body === undefined ? undefined : JSON.parse(request.body);
    const answer = await approve(`Api '${api.name}' wants to ${api.method}`, { url: request.url, body }, { signal });
    return answer.ok;
  };
}
