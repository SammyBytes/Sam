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
  MOCK: "mock",
} as const;

/** A value from {@link AgentRunner}. */
export type AgentRunnerKind = (typeof AgentRunner)[keyof typeof AgentRunner];

/**
 * Workspace isolation modes available to local agents.
 *
 * @remarks
 * Kept in `spec` so the compiler can validate `isolate:` without importing the
 * runtime. The runtime owns the actual worktree adapter.
 */
export const IsolateAgentRunner = {
  ISOLATE: "isolate",
  NONE: "none",
} as const;

/** A value from {@link IsolateAgentRunner}. */
export type IsolateAgentRunnerKind =
  (typeof IsolateAgentRunner)[keyof typeof IsolateAgentRunner];
