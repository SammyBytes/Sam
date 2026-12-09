/**
 * Permission modes accepted by Claude Code's `--permission-mode`.
 *
 * @remarks
 * The list mirrors the CLI. Sam validates the declared value in the compiler
 * and forwards it unchanged to the runner.
 */
export const CLAUDE_PERMISSION_MODES = [
  "default",
  "acceptEdits",
  "plan",
  "auto",
  "dontAsk",
  "bypassPermissions",
  "manual",
] as const;

/** A value from {@link CLAUDE_PERMISSION_MODES}. */
export type ClaudePermissionMode = (typeof CLAUDE_PERMISSION_MODES)[number];
