import type { ParallelResult, Result, WorkerOutcome } from "./result";
import type { AgentError } from "./errors";
import type { FlowUsageReport } from "./usage/usage";
import type { z } from "zod";
import type { MarkPhase } from "./events";

export type Runtime = {
  use: <TSchema>(
    agentName: string,
    inputPrompt: string,
    schema: z.ZodType<TSchema>,
    options?: { signal?: AbortSignal; node?: string },
  ) => Promise<Result<TSchema, AgentError>>;
  useUnsafe: (
    agentName: string,
    inputPrompt: string,
    options?: { signal?: AbortSignal; node?: string },
  ) => Promise<Result<string, AgentError>>;
  file: (path: string) => Promise<string>;
  /**
   * Reports a control-flow position (`if` branch, `for`/`loop` round). It is a
   * no-op unless a host decorates the runtime to observe it.
   */
  mark: (node: string, phase: MarkPhase) => void;

  /** Aggregated token and cost usage for this runtime instance. */
  getUsageReport: () => FlowUsageReport;
  /** Clears the usage collector, for hosts that reset between runs. */
  resetUsage: () => void;
  /** Kills pooled runner processes and releases the runtime's resources. */
  dispose: () => void;

  mapParallel: <TInput, TOutput>(
    iterable: Iterable<TInput>,
    options: {
      parallel: number;
      ordered?: boolean;
      signal?: AbortSignal;
      /** Node id of the `for`, so hosts can report its workers. */
      node?: string;
    },
    workerFn: (
      item: TInput,
      signal: AbortSignal,
    ) => Promise<WorkerOutcome<TOutput>>,
  ) => Promise<ParallelResult<TOutput>>;
};

// Runner, protocol and permission contracts live in `@sam-lang/spec`, the
// package both the compiler and the runtime are allowed to depend on.
export {
  AgentRunner,
  type AgentRunnerKind,
  ProviderProtocol,
  type ProviderProtocolKind,
  CLAUDE_PERMISSION_MODES,
  type ClaudePermissionMode,
} from "@sam-lang/spec";

