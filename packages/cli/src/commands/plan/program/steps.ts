/** The shape of `sam plan`'s output. */

import type { PlanNeed } from "./needs";

export type { PlanNeed, NeedField } from "./needs";

/** A planned agent call. */
export interface PlanAgentStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "agent";
  agent: string;
  /** `safe` validates a schema; `unsafe` trusts the runner output. */
  variant: "safe" | "unsafe";
  schema?: string;
  /** Exact prompt, or `null` when it depends on execution. */
  prompt: string | null;
  runner?: string;
  provider?: string;
  model?: string;
  /** Private fields this call is granted, as `Store.field`. */
  reads?: string[];
}

/** A planned check execution. */
export interface PlanCheckStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "check";
  name: string;
  /** Command declared by the check, if the declaration is present. */
  command?: string;
}

export interface PlanApproveStep {
  kind: "approve";
  id?: string;
  message: string;
}

export interface PlanPublishStep {
  kind: "publish";
  id?: string;
  name: string;
}

export interface PlanApiStep {
  kind: "api";
  id?: string;
  name: string;
}

/** One operation on a `store`. */
export interface PlanStoreStep {
  kind: "store";
  id?: string;
  /** `Name.operation`. */
  name: string;
}

/** A call a flow makes to a tool of an `mcp` server. */
export interface PlanMcpStep {
  kind: "mcp";
  id?: string;
  /** `server.tool`. */
  name: string;
}

/** Where an `api` sends data, so it can be read before anything runs. */
export interface PlanApi {
  name: string;
  method: string;
  /** The URL, or `env(NAME)` when it is only known at run time. */
  destination: string;
  /** Variable holding the credential. A literal one is never printed. */
  credential?: string;
}

/** Records the program keeps, and where. */
export interface PlanStore {
  name: string;
  provider: string;
  /** The file, for `sqlite`. */
  path?: string;
  keep?: number;
}

/** An MCP server and the only tools the program may use from it. */
export interface PlanMcp {
  name: string;
  /** The URL, or the command with its arguments. */
  destination: string;
  /** Variable holding the token. */
  credential?: string;
  /** Variables a local server gets. */
  env: string[];
  tools: { name: string; mutates: boolean }[];
}

/** Both sides of a conditional, at least one of which contains a call. */
export interface PlanBranchStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "branch";
  condition: string;
  then: PlanStep[];
  else: PlanStep[];
}

/** A bounded loop, planned once and annotated with its round cap. */
export interface PlanLoopStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "loop";
  maxRounds: string;
  body: PlanStep[];
}

/** A `for` body, planned once. */
export interface PlanForStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "for";
  iterator: string;
  iterable: string;
  parallel: boolean;
  body: PlanStep[];
}

/** One node in the static plan. */
export type PlanStep =
  | PlanAgentStep
  | PlanCheckStep
  | PlanApiStep
  | PlanMcpStep
  | PlanStoreStep
  | PlanApproveStep
  | PlanPublishStep
  | PlanBranchStep
  | PlanLoopStep
  | PlanForStep;

/** The static call graph of one flow. */
export interface PlanReport {
  flow: string;
  /** Number of agent call sites, not loop repetitions. */
  agents: number;
  /** Number of check call sites, not loop repetitions. */
  checks: number;
  /** Declared `api`s. Absent when the program has none. */
  apis?: PlanApi[];
  /** Declared `mcp` servers. Absent when the program has none. */
  mcp?: PlanMcp[];
  /** Declared `store`s. Absent when the program has none. */
  stores?: PlanStore[];
  /** Variables this flow depends on, by name. Absent when there are none. */
  needs?: PlanNeed[];
  steps: PlanStep[];
}
