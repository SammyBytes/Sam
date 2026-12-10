import type {
  AgentRunnerKind,
  ClaudePermissionMode,
  IsolateAgentRunnerKind,
} from "@sam-lang/spec";

export { CLAUDE_PERMISSION_MODES } from "@sam-lang/spec";
export type { ClaudePermissionMode } from "@sam-lang/spec";

export type LocalAgentConfig = {
  name: string;
  runner: AgentRunnerKind;
  workspace: string;
  systemPrompt?: string;
  isolate?: IsolateAgentRunnerKind;
  model?: string;
  /** Milliseconds. Enforced for every runner (process and HTTP). */
  timeout?: number;
  /** HTTP providers only. The parser rejects it for the `claude` runner. */
  temperature?: number;
  /** HTTP providers only. The parser rejects it for the `claude` runner. */
  maxTokens?: number;
  maxInputChars?: number;
  /** HTTP providers only. The parser rejects it for the `claude` runner. */
  retries?: number;
  reasoningEffort?: "low" | "medium" | "high";
  /** Claude Code `--permission-mode`. */
  permissionMode?: ClaudePermissionMode;
  /** Claude Code `--max-turns`. */
  maxTurns?: number;
  /** Claude Code `--fallback-model`. */
  fallbackModel?: string;
  /** Comma-separated Claude Code `--allowedTools` entries. */
  allowedTools?: string;
  /** Comma-separated Claude Code `--disallowedTools` entries. */
  disallowedTools?: string;
  /** Claude Code `--max-budget-usd`. */
  maxBudgetUsd?: number;
  /** Claude Code `--bare`, which skips project/user config discovery. */
  bare?: boolean;
  /** Whether the agent acknowledged workspace writes. Validated at compile time. */
  allowWrites?: boolean;
  /** Comma-separated globs the run may change, enforced after execution. */
  allowPaths?: string;
  /** Comma-separated model allow-list, enforced at runtime after env expansion. */
  allowedModels?: string;
  /** Authentication the run expects. Documentation and validation only. */
  auth?: "session" | "api_key";
  /** Capability instance names resolved by the runtime. */
  capabilities?: string[];
};

export type ProviderAgentConfig = {
  name: string;
  provider: string;
  model: string;
  systemPrompt?: string;
  timeout?: number;
  temperature?: number;
  maxTokens?: number;
  maxInputChars?: number;
  retries?: number;
  reasoningEffort?: "low" | "medium" | "high";
};

export type AgentConfig = LocalAgentConfig | ProviderAgentConfig;
