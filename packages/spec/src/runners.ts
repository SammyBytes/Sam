import { CLAUDE_PERMISSION_MODES } from "./permissions";

/**
 * Execution strategies a local agent can declare with `runner:`.
 *
 * @remarks
 * This is a closed set on purpose. Adding a runner is a language change: it
 * needs a parser entry, a runtime strategy and documentation.
 */
export const AgentRunner = {
  OPENCODE: "opencode",
  CLAUDE: "claude",
  ANTIGRAVITY: "antigravity",
  MOCK: "mock",
} as const;

/** A value from {@link AgentRunner}. */
export type AgentRunnerKind = (typeof AgentRunner)[keyof typeof AgentRunner];

/** What one runner can honor. Anything not listed here is refused when compiling, never silently ignored. */
export interface RunnerProfile {
  /** Agent properties beyond the common ones that this runner acts on. */
  readonly properties: readonly string[];
  /** Common properties this runner has no way to honor. */
  readonly refused: readonly string[];
  /** `permission_mode` values it accepts. */
  readonly permissionModes: readonly string[];
  /** The ones among them that can modify the workspace. */
  readonly writeModes: readonly string[];
}

const NOTHING: RunnerProfile = { properties: [], refused: [], permissionModes: [], writeModes: [] };

/**
 * Per runner.
 *
 * @remarks
 * A runner that lists `permissions` can be held to them: it runs read-only unless a write mode is declared, and its
 * writes happen in an isolated copy where `allow_paths` is checked afterwards. `timeout` is not listed anywhere: the
 * process executor enforces it for every runner.
 */
export const RUNNER_PROFILES: Readonly<Record<AgentRunnerKind, RunnerProfile>> = {
  claude: {
    properties: ["permission_mode", "max_turns", "fallback_model", "allowed_tools", "disallowed_tools", "max_budget_usd", "bare", "permissions"],
    // Claude Code has no such controls, and Sam does not retry process runs
    refused: ["temperature", "max_tokens", "retries"],
    permissionModes: CLAUDE_PERMISSION_MODES,
    writeModes: ["acceptEdits", "bypassPermissions"],
  },
  antigravity: {
    properties: ["permission_mode", "permissions"],
    refused: ["temperature", "max_tokens", "retries"],
    // "plan" is Sam's read-only; `agy` has its own plan mode, which is something else
    permissionModes: ["plan", "acceptEdits"],
    writeModes: ["acceptEdits"],
  },
  opencode: {
    properties: ["permission_mode", "permissions"],
    refused: [],
    permissionModes: ["plan", "acceptEdits"],
    writeModes: ["acceptEdits"],
  },
  mock: NOTHING,
};
