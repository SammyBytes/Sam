import type { z } from "zod";
import {
  err,
  mockValueFromSchema,
  ok,
  runCheck,
  type AgentConfig,
  type AgentError,
  type Result,
  type Runtime,
  type RunnerUsage,
  type UsageCollector,
} from "@sam-lang/runtime";

/** One agent call that a dry run would make. */
export interface DryRunAgentRequest {
  kind: "agent";
  agent: string;
  prompt: string;
  /** Whether the call expects a schema-validated result. */
  schema: boolean;
  runner?: string;
  provider?: string;
  model?: string;
  workspace?: string;
}

/** One check command that a dry run would run. */
export interface DryRunCheckRequest {
  kind: "check";
  command: string;
  cwd: string;
  timeoutMs: number;
}

/** A planned effect, captured without executing it. */
export type DryRunRequest = DryRunAgentRequest | DryRunCheckRequest;

/** The plan produced by a dry run. */
export interface DryRunReport {
  requests: DryRunRequest[];
}

/** Collects planned effects in call order. */
export class DryRunCollector {
  private readonly requests: DryRunRequest[] = [];

  record(request: DryRunRequest): void {
    this.requests.push(request);
  }

  report(): DryRunReport {
    return { requests: [...this.requests] };
  }
}

/**
 * Replaces the agent side of a runtime with a non-executing plan.
 *
 * @remarks
 * `use` and `useUnsafe` record the prompt they would send and return a
 * schema-shaped mock. No runner process, provider request, worktree or publish
 * operation is started. Read-only runtime methods such as `file` are preserved.
 *
 * @param base - Real runtime whose non-agent methods are reused.
 * @param agents - Agent declarations from the compiled module.
 * @param collector - Sink for planned requests.
 * @param usage - Collector that receives the rough token estimate.
 * @returns A runtime that never executes an agent.
 */
export function createDryRunRuntime(
  base: Runtime,
  agents: readonly AgentConfig[],
  collector: DryRunCollector,
  usage: UsageCollector,
): Runtime {
  const findAgent = (name: string): AgentConfig | undefined =>
    agents.find((agent) => agent.name === name);

  const missingAgent = (agentName: string): Result<never, AgentError> =>
    err({
      code: "AGENT_NOT_FOUND",
      agentName,
      message: `Agent ${agentName} not found.`,
    });

  return {
    ...base,

    use: async <TSchema>(
      agentName: string,
      inputPrompt: string,
      schema: z.ZodType<TSchema>,
    ) => {
      const agent = findAgent(agentName);
      if (!agent) return missingAgent(agentName);

      recordAgentRequest(collector, usage, agent, inputPrompt, true);
      return ok(mockValueFromSchema(schema) as TSchema);
    },

    useUnsafe: async (agentName: string, inputPrompt: string) => {
      const agent = findAgent(agentName);
      if (!agent) return missingAgent(agentName);

      recordAgentRequest(collector, usage, agent, inputPrompt, false);
      return ok(`Mock output for: ${inputPrompt}`);
    },
  };
}

/**
 * Replaces `check` execution with a recorded, always-successful result.
 *
 * @param collector - Sink for planned commands.
 * @returns A `runCheck`-compatible function that never spawns a process.
 */
export function createDryRunCheck(
  collector: DryRunCollector,
): typeof runCheck {
  return async (spec, _options) => {
    collector.record({
      kind: "check",
      command: spec.command,
      cwd: spec.cwd,
      timeoutMs: spec.timeoutMs,
    });
    return { ok: true, exit_code: 0, output_tail: "" };
  };
}

/**
 * Formats a dry-run plan for humans.
 *
 * @param report - Requests captured during the run.
 * @returns Multi-line text; prompts are truncated for readability.
 */
export function formatDryRunReport(report: DryRunReport): string {
  const lines = [
    "dry-run: no agent, check or network call was executed.",
  ];

  if (report.requests.length === 0) {
    lines.push("  no agent or check calls were planned.");
    return lines.join("\n");
  }

  for (const request of report.requests) {
    if (request.kind === "check") {
      lines.push(
        `  check ${JSON.stringify(request.command)} cwd=${request.cwd} timeout=${request.timeoutMs}ms`,
      );
      continue;
    }

    const target = request.provider
      ? `provider=${request.provider} model=${request.model}`
      : `runner=${request.runner}`;
    const schema = request.schema ? " schema" : "";
    lines.push(
      `  agent ${request.agent} (${target})${schema} prompt=${preview(request.prompt)}`,
    );
  }

  return lines.join("\n");
}

function recordAgentRequest(
  collector: DryRunCollector,
  usage: UsageCollector,
  agent: AgentConfig,
  inputPrompt: string,
  schema: boolean,
): void {
  const request: DryRunAgentRequest = {
    kind: "agent",
    agent: agent.name,
    prompt: inputPrompt,
    schema,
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

function preview(value: string): string {
  const text =
    value.length > 160 ? `${value.slice(0, 157)}...` : value;
  return JSON.stringify(text);
}
