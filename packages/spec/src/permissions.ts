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

/** Claude Code tools that run commands: denied unless `allow_commands`. */
export const CLAUDE_COMMAND_TOOLS: readonly string[] = ["Bash", "PowerShell", "Monitor"];

/** Claude Code tools that reach the web: denied unless `allow_web`. */
export const CLAUDE_WEB_TOOLS: readonly string[] = ["WebFetch", "WebSearch"];

/**
 * Claude Code tools that reach beyond the run: the person's account, other sessions, later runs or another folder.
 * No permission grants them.
 */
export const CLAUDE_NEVER_TOOLS: readonly string[] = [
  "RemoteTrigger",
  "CronCreate",
  "CronDelete",
  "CronList",
  "ScheduleWakeup",
  "PushNotification",
  "SendMessage",
  "ListAgents",
  "SavePlugin",
  "EnterWorktree",
  "ExitWorktree",
];
