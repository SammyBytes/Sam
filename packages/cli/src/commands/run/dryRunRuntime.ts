import type { z } from "zod";
import {
  createStores,
  err,
  mockValueFromSchema,
  ok,
  type AgentConfig,
  type AgentError,
  type Result,
  type Runtime,
  type RunnerUsage,
  type UsageCollector,
} from "@sam-lang/runtime";
import type { DryRunAgentRequest, DryRunCollector } from "./dryRun";
import {
  outcomeFor,
  type DryRunOutcomePolicy,
  type SyntheticOutcome,
} from "./dryRunPolicy";

const PASS = {
  default: "pass" as const,
  overrides: new Map<string, SyntheticOutcome>(),
};

/**
 * Replaces the agent side of a runtime with a non-executing plan.
 *
 * @remarks
 * `use` and `useUnsafe` record the prompt they would send and return either a
 * schema-shaped mock or a synthetic `EXECUTION_ERROR`. No runner process,
 * provider request, worktree or publish operation is started. Read-only
 * runtime methods such as `file` are preserved.
 *
 * @param base - Real runtime whose non-agent methods are reused.
 * @param agents - Agent declarations from the compiled module.
 * @param collector - Sink for planned requests.
 * @param usage - Collector that receives the rough token estimate.
 * @param policy - Outcomes for each agent; defaults to every agent passing.
 * @returns A runtime that never executes an agent.
 */
export function createDryRunRuntime(
  base: Runtime,
  agents: readonly AgentConfig[],
  collector: DryRunCollector,
  usage: UsageCollector,
  policy?: DryRunOutcomePolicy,
  requireApproval = false,
  /** Destinations that declare `approve: true`. */
  asking: ReadonlySet<string> = new Set(),
): Runtime {
  const findAgent = (name: string): AgentConfig | undefined =>
    agents.find((agent) => agent.name === name);

  const missingAgent = (agentName: string): Result<never, AgentError> =>
    err({
      code: "AGENT_NOT_FOUND",
      agentName,
      message: `Agent ${agentName} not found.`,
    });

  const planAgent = (
    agent: AgentConfig,
    inputPrompt: string,
    schema: boolean,
  ): SyntheticOutcome => {
    const outcome = outcomeFor(policy?.agents ?? PASS, agent.name);
    recordAgentRequest(collector, usage, agent, inputPrompt, schema, outcome);
    return outcome;
  };

  const stores = createStores({ inMemory: true });

  return {
    ...base,

    // nobody is asked: the answer comes from --dry-run-approve
    approve: async (message, data) => {
      const outcome = outcomeFor(policy?.approvals ?? PASS, message);
      collector.record({ kind: "approve", message, outcome });
      return outcome === "pass" ? ok(data) : err({ code: "APPROVAL_DENIED", message: `Not approved: ${message}` });
    },

    // nothing is committed, pushed or opened
    publish: async (vcs, title) => {
      if (requireApproval || asking.has(vcs)) {
        const message = `Publish '${vcs}'?`;
        const answer = outcomeFor(policy?.approvals ?? PASS, message);
        collector.record({ kind: "approve", message, outcome: answer });
        if (answer === "fail") return err({ code: "APPROVAL_DENIED", agentName: `publish ${vcs}`, message: `'publish ${vcs}' was not approved; nothing was published.` });
      }
      collector.record({ kind: "publish", vcs, title });
      return ok({ location: "" });
    },

    // no server is started: the answer is shaped by the call's schema
    mcp: async (server, tool, _args, options) => {
      const name = `${server.name}.${tool}`;
      const failed = (code: "APPROVAL_DENIED" | "MCP_TOOL_ERROR", message: string) => err({ code, serverName: server.name, toolName: tool, message });
      if (options?.approve || (requireApproval && server.tools.some((item) => item.name === tool && item.mutates))) {
        const message = `Tool '${name}' wants to run`;
        const answer = outcomeFor(policy?.approvals ?? PASS, message);
        collector.record({ kind: "approve", message, outcome: answer });
        if (answer === "fail") return failed("APPROVAL_DENIED", `'${name}' was not approved; nothing was sent.`);
      }
      const outcome = outcomeFor(policy?.apis ?? PASS, name);
      collector.record({ kind: "mcp", tool: name, outcome });
      if (outcome === "fail") return failed("MCP_TOOL_ERROR", `'${name}' was forced to fail by --dry-run-api.`);
      return ok(options?.schema ? mockValueFromSchema(options.schema) : "");
    },

    // nothing is read from or written to disk: each store starts empty
    store: async (definition, operation, request) => stores.run(definition, operation, request),

    // nothing is sent: the answer is shaped by `returns`
    call: async (api) => {
      if (requireApproval && api.method !== "GET") {
        const message = `Api '${api.name}' wants to ${api.method}`;
        const answer = outcomeFor(policy?.approvals ?? PASS, message);
        collector.record({ kind: "approve", message, outcome: answer });
        if (answer === "fail") return err({ code: "APPROVAL_DENIED", apiName: api.name, message: `Api '${api.name}' was not approved; nothing was sent.` });
      }
      const outcome = outcomeFor(policy?.apis ?? PASS, api.name);
      collector.record({ kind: "api", api: api.name, method: api.method, path: api.path, outcome });
      if (outcome === "fail") {
        return err({ code: "API_HTTP_ERROR", apiName: api.name, message: `Api '${api.name}' was forced to fail by --dry-run-api.` });
      }
      return ok(api.returns ? mockValueFromSchema(api.returns) : null);
    },

    use: async <TSchema>(
      agentName: string,
      inputPrompt: string,
      schema: z.ZodType<TSchema>,
    ) => {
      const agent = findAgent(agentName);
      if (!agent) return missingAgent(agentName);

      if (planAgent(agent, inputPrompt, true) === "fail") {
        return forcedAgentFailure(agent);
      }
      return ok(mockValueFromSchema(schema) as TSchema);
    },

    useUnsafe: async (agentName: string, inputPrompt: string) => {
      const agent = findAgent(agentName);
      if (!agent) return missingAgent(agentName);

      if (planAgent(agent, inputPrompt, false) === "fail") {
        return forcedAgentFailure(agent);
      }
      return ok(`Mock output for: ${inputPrompt}`);
    },
  };
}

function forcedAgentFailure(
  agent: AgentConfig,
): Result<never, AgentError> {
  return err({
    code: "EXECUTION_ERROR",
    agentName: agent.name,
    runner: "dry-run",
    exitCode: 1,
    stderr: "dry-run: forced agent failure",
    message: `Agent '${agent.name}' was forced to fail by --dry-run-agent.`,
  });
}

function recordAgentRequest(
  collector: DryRunCollector,
  usage: UsageCollector,
  agent: AgentConfig,
  inputPrompt: string,
  schema: boolean,
  outcome: SyntheticOutcome,
): void {
  const request: DryRunAgentRequest = {
    kind: "agent",
    agent: agent.name,
    prompt: inputPrompt,
    schema,
    outcome,
  };

  if ("provider" in agent) {
    request.provider = agent.provider;
    request.model = agent.model;
  } else {
    request.runner = agent.runner;
    request.workspace = agent.workspace;
    if (agent.model !== undefined) request.model = agent.model;
  }

  collector.record(request);
  usage.record(agent.name, estimateUsage(agent, inputPrompt));
}

/** Rough input estimate: four characters per token, cost unknown. */
function estimateUsage(agent: AgentConfig, inputPrompt: string): RunnerUsage {
  const characters = inputPrompt.length + (agent.systemPrompt?.length ?? 0);
  return {
    inputTokens: Math.ceil(characters / 4),
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    costUsd: null,
    source: "estimated",
  };
}
