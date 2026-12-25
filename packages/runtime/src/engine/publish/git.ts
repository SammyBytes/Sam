import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import type { WorktreeSession } from "../worktree/worktreeManager";

const MAX_OUTPUT_TAIL = 4000;

/** Raw result of a git command. */
export interface GitCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface GitCommandOptions {
  env?: Record<string, string | undefined>;
  signal?: AbortSignal;
}

/** Keeps the end of the output, where failures usually are. */
export function outputTail(text: string): string {
  const clean = text.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, "").trim();
  if (clean.length <= MAX_OUTPUT_TAIL) return clean;
  return `…${clean.slice(clean.length - MAX_OUTPUT_TAIL)}`;
}

/** Runs `git` synchronously in a given directory. */
export function runGit(
  args: string[],
  cwd: string,
  options: GitCommandOptions = {},
): GitCommandResult {
  const result = Bun.spawnSync({
    cmd: ["git", ...args],
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: options.env,
    signal: options.signal,
  });

  return {
    // null when a signal ended the process
    exitCode: result.exitCode ?? 1,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
}

function publishError(
  session: WorktreeSession,
  agentName: string,
  stage: "commit" | "push" | "pr",
  message: string,
  result?: GitCommandResult,
): AgentError {
  return {
    code: "PUBLISH_FAILED",
    agentName,
    capability: "vcs",
    stage,
    exit_code: result?.exitCode,
    output_tail: result ? outputTail(`${result.stdout}\n${result.stderr}`) : undefined,
    worktree: { path: session.worktreePath, branch: session.branch },
    message,
  };
}

/**
 * Stages every change and commits it when there is something new.
 *
 * @remarks
 * An agent may have committed inside the worktree already, so a clean status is
 * not an error by itself. The caller checks {@link hasCommitsAhead} after this.
 */
export function commitAll(
  session: WorktreeSession,
  agentName: string,
  message: string,
  options: GitCommandOptions = {},
): Result<void, AgentError> {
  const add = runGit(["add", "-A"], session.worktreePath, options);
  if (add.exitCode !== 0) {
    return err(
      publishError(
        session,
        agentName,
        "commit",
        `Failed to stage changes for agent '${agentName}': ${outputTail(add.stderr)}`,
        add,
      ),
    );
  }

  const status = runGit(
    ["status", "--porcelain"],
    session.worktreePath,
    options,
  );
  if (status.exitCode !== 0) {
    return err(
      publishError(
        session,
        agentName,
        "commit",
        `Failed to inspect changes for agent '${agentName}': ${outputTail(status.stderr)}`,
        status,
      ),
    );
  }

  if (status.stdout.trim().length === 0) {
    return ok(undefined);
  }

  const commit = runGit(
    ["commit", "-m", message],
    session.worktreePath,
    options,
  );
  if (commit.exitCode !== 0) {
    return err(
      publishError(
        session,
        agentName,
        "commit",
        `Failed to commit changes for agent '${agentName}': ${outputTail(commit.stderr)}`,
        commit,
      ),
    );
  }

  return ok(undefined);
}

/** Returns whether the branch has at least one commit after the base commit. */
export function hasCommitsAhead(
  session: WorktreeSession,
  options: GitCommandOptions = {},
): Result<boolean, AgentError> {
  const count = runGit(
    ["rev-list", "--count", `${session.baseCommit}..HEAD`],
    session.worktreePath,
    options,
  );
  if (count.exitCode !== 0) {
    return err(
      publishError(
        session,
        "",
        "commit",
        `Failed to compare the worktree with its base: ${outputTail(count.stderr)}`,
        count,
      ),
    );
  }

  return ok(Number.parseInt(count.stdout.trim(), 10) > 0);
}

/** Pushes the worktree branch to `origin`. */
export function pushBranch(
  session: WorktreeSession,
  agentName: string,
  options: GitCommandOptions = {},
): Result<void, AgentError> {
  const push = runGit(
    ["push", "-u", "origin", session.branch],
    session.worktreePath,
    options,
  );
  if (push.exitCode !== 0) {
    return err(
      publishError(
        session,
        agentName,
        "push",
        `Failed to push branch '${session.branch}' for agent '${agentName}': ${outputTail(push.stderr)}`,
        push,
      ),
    );
  }

  return ok(undefined);
}
