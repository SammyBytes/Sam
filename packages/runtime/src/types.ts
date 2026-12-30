import type { StoreDefinition, StoreError, StoreOperation, StoreRequest } from "./store/types";
import type { McpCallError, McpCallOptions, McpDefinition } from "./mcp";
import type { Approve } from "./approval/approval";
import type { Published } from "./engine/publish/destination";
import type { ApiCall } from "./api/client";
import type { runCheck } from "./builtins/check";
import type { ParallelResult, Result, WorkerOutcome } from "./result";
import type { AgentError } from "./errors";
import type { FlowUsageReport } from "./usage/usage";
import type { z } from "zod";
import type { MarkPhase, RetryInfo } from "./events";

/** Per-call options for `use` and `useUnsafe`. */
export interface UseOptions {
  /** `reads [Store.field]`: private values this call may receive as they are. */
  reads?: readonly string[];
  signal?: AbortSignal;
  /** Node id of the call site, so hosts can report this call. */
  node?: string;
  /** Called when a failed HTTP attempt is about to be retried. */
  onRetry?: (info: RetryInfo) => void;
}

export type Runtime = {
  use: <TSchema>(
    agentName: string,
    inputPrompt: string,
    schema: z.ZodType<TSchema>,
    options?: UseOptions,
  ) => Promise<Result<TSchema, AgentError>>;
  useUnsafe: (
    agentName: string,
    inputPrompt: string,
    options?: UseOptions,
  ) => Promise<Result<string, AgentError>>;
  file: (path: string) => Promise<string>;
  /** `call Api(...)`: an HTTP request made by Sam from a declared `api`. */
  call: ApiCall;
  /** `value` as a model would receive it, with private data replaced. For whatever shows a run. */
  redact?: (value: unknown) => Promise<unknown>;
  /** `Name.append(...)` and the other operations of a `store`. */
  store: (definition: StoreDefinition, operation: StoreOperation, request?: StoreRequest) => Promise<Result<unknown, StoreError>>;
  /** `server.tool(...)`: a call Sam makes to a declared `mcp` server. */
  mcp: (server: McpDefinition, tool: string, args: Record<string, unknown>, options?: McpCallOptions) => Promise<Result<unknown, McpCallError>>;
  /** `approve "question" (value)`: a person's yes before going on. */
  approve: Approve;

  /** `publish Copy(title, body)`: Sam hands the text to the destination `Copy` declares. */
  publish: (vcs: string, title: string, body: string, options?: { signal?: AbortSignal }) => Promise<Result<Published, AgentError>>;
  /** Wraps a check runner so each result is in the audit before the flow gets it. */
  recordChecks: (run: typeof runCheck) => typeof runCheck;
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

  /** `chunk(text, maxChars)`: a private value is never cut, so it stays recognisable. */
  chunk: (text: string, maxChars: number) => string[];
  /** A value inside a template string: objects as JSON, everything else as it is. */
  text: (value: unknown) => unknown;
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

