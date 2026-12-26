import type { AgentError } from "../../errors";
import type { RetryInfo } from "../../events";
import type { Result } from "../../result";
import type { Filter } from "../../mcp/filter";
import type { Recorder } from "../recorder";
import type { RunnerUsage } from "../../usage/usage";
import type { RunnerSupervisor } from "../runnerSupervisor";
import type { DirectoryCopies } from "../worktree/directoryCopies";
import type { SharedWorktrees } from "../worktree/sharedWorktree";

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
  /** Makes text safe to send to the model: the same data protection a prompt goes through. */
  protect?: (text: string) => Promise<Result<string, AgentError>>;
  /** Reports a failed attempt that is about to be retried. */
  onRetry?: (info: RetryInfo) => void;
  /** The run's shared worktrees, for `vcs { share: run }`. */
  shared?: SharedWorktrees;
  directories?: DirectoryCopies;
  recorder?: Recorder;
  /** Starts the filter for an agent that was granted MCP tools. */
  toolFilter?: (agentName: string, granted: string[]) => Filter;
}
