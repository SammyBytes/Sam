import { err } from "../result";
import { chunk } from "../builtins/chunk";
import { plainValues } from "../privacy/sensitive";
import type z from "zod";
import { createStores } from "../store/store";
import { createApiClient } from "../api/client";
import { createMcpCaller } from "../mcp/caller";
import { startFilter } from "../mcp/filter";
import type { ApiRequest } from "../api/request";
import type { ApiDefinition } from "../api/types";
import { createApprove, type Approve } from "../approval/approval";
import { readWorkspaceFile } from "../builtins/file";
import type { AgentError } from "../errors";
import { createDataGuard } from "../privacy/guard";
import { ok, type ParallelResult, type Result, type WorkerOutcome } from "../result";
import type { Runtime, UseOptions } from "../types";
import { createUsageCollector, type FlowUsageReport, type UsageCollector } from "../usage/usage";
import { createAgentRun } from "./agentRun";
import type { AgentConfig } from "./agents/agentConfig";
import { readAnswer } from "./answer";
import type { CapabilityConfig } from "./capabilities";
import type { RuntimeOptions } from "./options";
import { parallelExecute } from "./parallelExecutor";
import { publish } from "./publish/publish";
import type { ProviderConfig } from "./provider/providerConfig";
import { createRecorder } from "./recorder";
import { createRunnerSupervisor } from "./runnerSupervisor";
import { protectSecrets } from "./secrets";
import { createTokenBudget } from "./tokenBudget";
import { DirectoryCopies } from "./worktree/directoryCopies";
import { SharedWorktrees } from "./worktree/sharedWorktree";

export type { RuntimeOptions } from "./options";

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
  const recorder = createRecorder(runtimeOptions.audit, guard, runtimeOptions.approverName);
  const ask = createApprove(runtimeOptions.approver);
  const approve: Approve = async (message, data, options) => {
    const answer = await ask(message, data, options);
    await recorder.approval(message, data, answer.ok);
    return answer;
  };
  const send = createApiClient({
    allowedHosts: runtimeOptions.apiAllowedHosts,
    onCall: runtimeOptions.onApiCall,
    onRetry: (api, attempt, reason) => recorder.retry({ api: api.name }, attempt, reason),
    confirm: runtimeOptions.requireApproval ? confirmWrites(approve) : undefined,
  });

  const tools = createMcpCaller({
    cwd: runtimeOptions.workspace ?? process.cwd(),
    allowedHosts: runtimeOptions.mcpAllowedHosts,
    requireApproval: runtimeOptions.requireApproval,
    confirm: async (question, data, signal) => (await approve(question, data, { signal })).ok,
  });

  const stores = createStores({ workspace: runtimeOptions.workspace, policy: runtimeOptions.storePolicy });

  const runAgent = createAgentRun({
    agents: agentMap,
    providers: providerMap,
    capabilities: capabilityMap,
    budget,
    guard,
    watchPolicy: runtimeOptions.watchPolicy,
    grantsRefused: runtimeOptions.storePolicy?.allowGrants === false,
    recorder,
    execution: {
      forgeFetch: runtimeOptions.forgeFetch,
      forgeApiBaseUrl: runtimeOptions.forgeApiBaseUrl,
      recordUsage,
      supervisor: runnerSupervisor,
      shared,
      directories,
      recorder,
      toolFilter: (agentName, granted) =>
        startFilter({
          granted,
          servers: runtimeOptions.mcpServers ?? [],
          // the same path as a flow's call: compared with the lock, recorded, and protected before a model reads it
          call: async (server, tool, args) => {
            const result = await tools.call(server, tool, args);
            await recorder.mcp(server.name, tool, args, result, agentName);
            const said = result.ok ? (typeof result.value === "string" ? result.value : JSON.stringify(result.value)) : result.error.message;
            const safe = await guard.outbound(said);
            return safe.ok ? { text: safe.value, failed: !result.ok } : { text: "The data protector refused this answer.", failed: true };
          },
        }),
    },
  });

  return {
    approve,

    async redact(value) {
      const text = typeof value === "string" ? value : JSON.stringify(value);
      if (text === undefined) return value;
      const safe = await guard.outbound(text);
      if (!safe.ok) return "[withheld: the data protector failed]";
      if (typeof value === "string") return safe.value;
      try {
        return JSON.parse(safe.value);
      } catch {
        return safe.value;
      }
    },

    async call(api, args, options) {
      const result = await send(api, args, options);
      if (result.ok) guard.learn(api.returns, result.value);
      await recorder.api(api, args, result);
      return result;
    },

    chunk: (text, maxChars) => chunk(text, maxChars, guard.spans(text)),

    async store(definition, operation, request) {
      // learned first: a refused or unmatched operation leaves the flow holding the values all the same
      for (const given of [request?.record, request?.where]) guard.learnStored(definition.name, definition.schema, given);
      // what is written to an unmarked field is plain data for every later run
      if (operation === "append" && definition.provider === "sqlite") {
        const exposed = plainValues(definition.schema, request?.record).find((found) => guard.spans(found.value).length > 0);
        if (exposed) {
          return err({
            code: "STORE_PRIVATE_VALUE",
            storeName: definition.name,
            message: `Store '${definition.name}': '${exposed.field}' holds a private value and is not marked 'sensitive'; nothing was saved.`,
          });
        }
      }
      const result = stores.run(definition, operation, request);
      // private values read back are kept from models like any other
      if (result.ok) for (const record of [result.value].flat()) guard.learnStored(definition.name, definition.schema, record);
      return result;
    },

    async mcp(server, tool, args, options) {
      const result = await tools.call(server, tool, args, options);
      // a tool answers from another system too: its marked values are kept from models
      if (result.ok) guard.learn(options?.schema, result.value);
      await recorder.mcp(server.name, tool, args, result);
      return result;
    },

    async publish(vcs, title, body, options) {
      const host = {
        capabilities: capabilityMap,
        shared,
        guard,
        recorder,
        forgeFetch: runtimeOptions.forgeFetch,
        forgeApiBaseUrl: runtimeOptions.forgeApiBaseUrl,
        workspace: runtimeOptions.workspace,
        requireApproval: runtimeOptions.requireApproval,
        confirm: async (question: string, data: unknown, signal?: AbortSignal) => (await approve(question, data, { signal })).ok,
      };
      const result = await publish(host, vcs, { title, body }, options?.signal);
      await recorder.publish(vcs, title, body, result);
      return result;
    },

    recordChecks(run) {
      return async (spec, options) => {
        let output: string | undefined;
        const result = await run(spec, { ...options, onOutput: (whole) => (output = whole) });
        await recorder.check(spec.name ?? "check", result, output ?? result.output_tail);
        return result;
      };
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

      const answer = await readAnswer(agentName, result.value, schema);
      if (!answer.ok) return answer;
      const data = guard.restore(answer.value);
      guard.echo(schema, data);
      return ok(data, { vcs: result.vcs, forge: result.forge });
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
      void tools.close();
      stores.close();
      shared.dispose();
      directories.dispose();
      if (ownsRunnerSupervisor) runnerSupervisor.dispose();
    },

    mark(): void {},

    text: (value) => (typeof value === "object" && value !== null ? JSON.stringify(value) : value),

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

/** Shows where a write goes and what it carries. Headers hold the token, so they stay out. */
function confirmWrites(approve: Approve) {
  return async (api: ApiDefinition, request: ApiRequest, signal?: AbortSignal): Promise<boolean> => {
    const body = request.body === undefined ? undefined : JSON.parse(request.body);
    const answer = await approve(`Api '${api.name}' wants to ${api.method}`, { url: request.url, body }, { signal });
    return answer.ok;
  };
}
