import type { StorePolicy } from "../store/types";
import type { McpDefinition } from "../mcp/types";
import type { AuditLog } from "../audit/log";
import type { ApiCallRecord } from "../api/types";
import type { Approver } from "../approval/approval";
import type { Protector } from "../privacy/protector";
import type { UsageCollector } from "../usage/usage";
import type { RunnerSupervisor, RunnerSupervisorOptions } from "./runnerSupervisor";
import type { TokenNotice } from "./tokenBudget";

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
  /** Hosts a remote `mcp` server may be on (`[mcp] allowed_hosts`). Every host when omitted. */
  mcpAllowedHosts?: readonly string[];
  /** The declared servers, for the agents that are given tools. */
  mcpServers?: McpDefinition[];
  /** Called before an agent runs; what it returns gives a `sam.toml` written meanwhile. */
  watchPolicy?: () => () => string | undefined;
  /** `[store]` of `sam.toml`. */
  storePolicy?: StorePolicy;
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
