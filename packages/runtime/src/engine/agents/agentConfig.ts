import type { AgentRunnerKind, ClaudePermissionMode } from "@sam-lang/spec";

export { CLAUDE_PERMISSION_MODES } from "@sam-lang/spec";
export type { ClaudePermissionMode } from "@sam-lang/spec";

export type LocalAgentConfig = {
  name: string;
  runner: AgentRunnerKind;
  workspace: string;
  systemPrompt?: string;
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
  /** `true` grants shell commands and `false` denies them; left out, as before edition 2027. */
  allowCommands?: boolean;
  /** The same for searching and reading the web. */
  allowWeb?: boolean;
  /** Comma-separated model allow-list, enforced at runtime after env expansion. */
  allowedModels?: string;
  /** Authentication the run expects. Documentation and validation only. */
  auth?: "session" | "api_key";
  /** Tokens this agent may use in a run before `fallback` or `onTokenLimit` applies. */
  tokenLimit?: number;
  /** The agent that takes its calls once the limit is used up. */
  fallback?: string;
  /** Without a fallback: refuse the call (default) or make it anyway and say so. */
  onTokenLimit?: "stop" | "warn";
  /** Capability instance names resolved by the runtime. */
  capabilities?: string[];
  /** Set by the runtime for one call: the filter that holds the agent's MCP tools. */
  mcp?: { configPath: string; toolNames: string[] };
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
  /** Tokens this agent may use in a run before `fallback` or `onTokenLimit` applies. */
  tokenLimit?: number;
  /** The agent that takes its calls once the limit is used up. */
  fallback?: string;
  /** Without a fallback: refuse the call (default) or make it anyway and say so. */
  onTokenLimit?: "stop" | "warn";
};

export type AgentConfig = LocalAgentConfig | ProviderAgentConfig;
