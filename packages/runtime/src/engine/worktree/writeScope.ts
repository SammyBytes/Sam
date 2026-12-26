import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import { changedSince, removeFiles, snapshotIgnored, type IgnoredSnapshot } from "./ignoredFiles";

/** Why a changed path was rejected. */
export type WriteViolationReason = "not_allowed" | "sensitive" | "agent_config";

/** A single path the run changed without permission. */
export interface WriteViolation {
  path: string;
  reason: WriteViolationReason;
}

/**
 * Paths that are never writable, even when an allow-list matches them.
 *
 * @remarks
 * CI workflows, credentials and signing material are the files most likely to
 * turn a misplaced edit into a security incident. They are denied in the
 * runtime, not only in the prompt.
 */
export const SENSITIVE_GLOBS = [
  ".env",
  ".env.*",
  "**/.env",
  "**/.env.*",
  ".github/workflows/**",
  ".github/actions/**",
  "**/*.pem",
  "**/*.key",
  "**/id_rsa*",
  "**/secrets/**",
  ".npmrc",
  "**/.npmrc",
  ".pypirc",
  "**/.pypirc",
  ".git/**",
] as const;

/**
 * Files an agent loads by itself: they can instruct it or name MCP servers and hooks,
 * which are commands. Written by one call, they would take effect at the next one.
 */
const AGENT_CONFIG_FILES = ["opencode.json", "opencode.jsonc", ".mcp.json", "claude.md"];
const AGENT_CONFIG_FOLDERS = [".opencode", ".claude", ".gemini"];

/** Any depth and any letter case, as on the filesystems that ignore it. */
export function isAgentConfigPath(path: string): boolean {
  const parts = normalizeWritePath(path).toLowerCase().split("/");
  return AGENT_CONFIG_FILES.includes(parts.at(-1)!) || parts.some((part) => AGENT_CONFIG_FOLDERS.includes(part));
}

/** Splits a comma-separated list, trimming and dropping empty entries. */
export function splitGlobs(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Normalizes a repository-relative path to forward slashes. */
export function normalizeWritePath(value: string): string {
  let path = value.replace(/\\/g, "/").trim();
  while (path.startsWith("./")) {
    path = path.slice(2);
  }
  return path;
}

/**
 * Converts a glob to a regular expression.
 *
 * @remarks
 * Supports `**` (any number of path segments), `*` (within one segment) and
 * `?` (one character, never `/`). Patterns are matched against the full
 * repository-relative path, so `src/**` covers everything under `src/`.
 */
export function globToRegExp(glob: string): RegExp {
  const pattern = normalizeWritePath(glob);
  let source = "^";

  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index]!;

    if (char === "*") {
      if (pattern[index + 1] === "*") {
        index++;
        if (pattern[index + 1] === "/") {
          index++;
          source += "(?:.*/)?";
        } else {
          source += ".*";
        }
      } else {
        source += "[^/]*";
      }
      continue;
    }

    if (char === "?") {
      source += "[^/]";
      continue;
    }

    source += /[\\^$+.()|{}[\]]/.test(char) ? `\\${char}` : char;
  }

  return new RegExp(`${source}$`);
}

/** True when the path matches the glob. */
export function matchesGlob(path: string, glob: string): boolean {
  return globToRegExp(glob).test(normalizeWritePath(path));
}

/** True when the path is in the always-denied set. */
export function isSensitivePath(path: string): boolean {
  return SENSITIVE_GLOBS.some((glob) => matchesGlob(path, glob));
}

/**
 * Finds changed paths that fall outside the allow-list or hit a deny rule.
 *
 * @param paths - Repository-relative paths reported by git.
 * @param allowPaths - Globs the agent declared in `permissions.allow_paths`.
 */
export function findWriteViolations(
  paths: string[],
  allowPaths: string[],
): WriteViolation[] {
  const violations: WriteViolation[] = [];

  for (const rawPath of paths) {
    const path = normalizeWritePath(rawPath);
    if (!path) continue;

    if (isAgentConfigPath(path)) {
      violations.push({ path, reason: "agent_config" });
      continue;
    }

    if (isSensitivePath(path)) {
      violations.push({ path, reason: "sensitive" });
      continue;
    }

    if (!allowPaths.some((glob) => matchesGlob(path, glob))) {
      violations.push({ path, reason: "not_allowed" });
    }
  }

  return violations;
}

function gitPaths(
  agentName: string,
  workspace: string,
  args: string[],
): Result<string[], AgentError> {
  const result = Bun.spawnSync({
    cmd: ["git", "-C", workspace, ...args],
    stdout: "pipe",
    stderr: "pipe",
  });

  if (result.exitCode !== 0) {
    return err({
      code: "WRITE_SCOPE_CHECK_FAILED",
      agentName,
      workspace,
      message: `Could not inspect changes in '${workspace}': ${result.stderr.toString().trim()}`,
    });
  }

  return ok(
    result.stdout
      .toString()
      .split("\0")
      .filter(Boolean),
  );
}

/** The ignored files the write scope covers: the ones it would refuse whatever `allow_paths` says. */
export function snapshotGuarded(workspace: string, agentName = ""): Result<IgnoredSnapshot, AgentError> {
  try {
    return ok(snapshotIgnored(workspace, (file) => isAgentConfigPath(file) || isSensitivePath(file)));
  } catch (error) {
    return err({
      code: "WRITE_SCOPE_CHECK_FAILED",
      agentName,
      workspace,
      message: `Could not inspect ignored files in '${workspace}': ${error instanceof Error ? error.message : String(error)}`,
    });
  }
}

/** A sensitive file that was there before is not the agent's doing; agent configuration is refused regardless. */
function blamedIgnored(before: IgnoredSnapshot, current: IgnoredSnapshot): string[] {
  const changed = new Set(changedSince(before, current));
  return [...current.keys()].filter((file) => isAgentConfigPath(file) || changed.has(file));
}

/** Adds to `baseline` the sensitive files that appeared or changed between two snapshots. */
export function excuseChanges(baseline: Map<string, string>, before: IgnoredSnapshot, after: IgnoredSnapshot): void {
  for (const file of changedSince(before, after)) {
    if (!isAgentConfigPath(file)) baseline.set(file, after.get(file)!);
  }
}

/** Deletes the guarded ignored files written since `baseline`, which `git clean` leaves. Throws if it cannot look. */
export function discardGuarded(workspace: string, baseline: IgnoredSnapshot): void {
  const current = snapshotGuarded(workspace);
  if (!current.ok) throw new Error(current.error.message);
  removeFiles(workspace, changedSince(baseline, current.value));
}

/**
 * Lists tracked and untracked changes against `baseCommit`, and guarded ignored files.
 *
 * @param baseline - Ignored files that existed before the agent ran; a new worktree has none.
 */
export function collectChangedPaths(
  workspace: string,
  agentName = "",
  baseCommit = "HEAD",
  baseline: IgnoredSnapshot = new Map(),
): Result<string[], AgentError> {
  const tracked = gitPaths(agentName, workspace, [
    "diff",
    "--name-only",
    "-z",
    "--no-renames",
    baseCommit,
  ]);
  if (!tracked.ok) return tracked;

  const untracked = gitPaths(agentName, workspace, [
    "ls-files",
    "--others",
    "--exclude-standard",
    "-z",
  ]);
  if (!untracked.ok) return untracked;

  const ignored = snapshotGuarded(workspace, agentName);
  if (!ignored.ok) return ignored;

  return ok([...new Set([...tracked.value, ...untracked.value, ...blamedIgnored(baseline, ignored.value)])]);
}

/**
 * Enforces `permissions.allow_paths` after the runner exits.
 *
 * @remarks
 * The check runs before the worktree is handed back, so a violating run can be
 * discarded before the caller sees it. It is a post-condition, not a sandbox:
 * the runner may have touched a path transiently, but no violating result is
 * returned and the isolated worktree is removed.
 */
export function validateWriteScope(
  agentName: string,
  workspace: string,
  allowPaths: string,
  baseCommit = "HEAD",
  baseline?: IgnoredSnapshot,
): Result<string[], AgentError> {
  const changed = collectChangedPaths(workspace, agentName, baseCommit, baseline);
  if (!changed.ok) return changed;
  return checkWriteScope(agentName, changed.value, allowPaths);
}

const REASONS: Record<WriteViolationReason, string> = {
  not_allowed: "is outside allow_paths",
  sensitive: "is a sensitive path",
  agent_config: "configures an agent",
};

/** The same rule over paths already known to have changed. */
export function checkWriteScope(
  agentName: string,
  changed: string[],
  allowPaths: string,
): Result<string[], AgentError> {
  const allowed = splitGlobs(allowPaths);
  const violations = findWriteViolations(changed, allowed);
  if (violations.length === 0) {
    return ok(changed);
  }

  const details = violations
    .map((violation) => `'${violation.path}' ${REASONS[violation.reason]}`)
    .join("; ");

  return err({
    code: "WRITE_SCOPE_VIOLATION",
    agentName,
    allowedPaths: allowed,
    violations,
    message: `Agent '${agentName}' changed paths it is not allowed to write: ${details}.`,
  });
}
