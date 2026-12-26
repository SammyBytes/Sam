import type { SyntheticOutcome } from "./dryRunPolicy";

/** One agent call that a dry run would make. */
export interface DryRunAgentRequest {
  kind: "agent";
  agent: string;
  prompt: string;
  /** Whether the call expects a schema-validated result. */
  schema: boolean;
  /** Synthetic outcome used to decide the branch. */
  outcome: SyntheticOutcome;
  runner?: string;
  provider?: string;
  model?: string;
  workspace?: string;
}

/** One check command that a dry run would run. */
export interface DryRunCheckRequest {
  kind: "check";
  name?: string;
  command: string;
  cwd: string;
  timeoutMs: number;
  /** Synthetic outcome used to decide the branch. */
  outcome: SyntheticOutcome;
}

/** One `call` that a dry run would send. Arguments are not recorded. */
export interface DryRunApiRequest {
  kind: "api";
  api: string;
  method: string;
  path: string;
  outcome: SyntheticOutcome;
}

/** A tool call a dry run would make. Arguments are not recorded. */
export interface DryRunMcpRequest {
  kind: "mcp";
  /** `server.tool`. */
  tool: string;
  outcome: SyntheticOutcome;
}

/** A question a dry run would ask. */
export interface DryRunApproveRequest {
  kind: "approve";
  message: string;
  outcome: SyntheticOutcome;
}

/** A publication a dry run leaves undone. */
export interface DryRunPublishRequest {
  kind: "publish";
  vcs: string;
  title: string;
}

/** A planned effect, captured without executing it. */
export type DryRunRequest = DryRunAgentRequest | DryRunCheckRequest | DryRunApiRequest | DryRunMcpRequest | DryRunApproveRequest | DryRunPublishRequest;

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
