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
