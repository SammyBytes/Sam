import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import fs from "fs";
import os from "os";
import type { LocalAgentConfig } from "../agents/agentConfig";
import path from "path";

export interface WorktreeSession {
  worktreePath: string;
  branch: string;
  repoRoot: string;
  /** Commit the worktree started from, used to inspect every change. */
  baseCommit: string;
}

/** Options supplied by a `vcs` capability. */
export interface WorktreeOptions {
  /** Create a disposable worktree for the agent's workspace. */
  mode?: "worktree";
  /** Folder where worktrees are created. Relative paths resolve from the repo root. */
  root?: string;
  /** Commit or branch to check out. Defaults to `HEAD`. */
  base?: string;
}

/**
 * Manages a git worktree for an agent's workspace.
 * A `vcs` capability with `mode: worktree` enables it.
 */
export class WorktreeManager {
  private session: WorktreeSession | null = null;

  constructor(
    private config: LocalAgentConfig,
    private abortSignal?: AbortSignal,
    private options: WorktreeOptions = {},
  ) {}

  async prepare(): Promise<Result<WorktreeSession | null, AgentError>> {
    const { workspace, name } = this.config;
    if (this.options.mode !== "worktree") {
      return ok(null);
    }

    if (!workspace) {
      return err({
        code: "WORKSPACE_NOT_DEFINED",
        agentName: name,
        message: `Workspace is not defined for agent '${name}'.`,
      });
    }

    if (!fs.existsSync(workspace)) {
      const resolvedWorkspace = path.resolve(workspace);
      return err({
        code: "WORKSPACE_NOT_FOUND",
        agentName: name,
        workspace: resolvedWorkspace,
        message: `Workspace '${resolvedWorkspace}' does not exist for agent '${name}'.`,
      });
    }

    const gitCheck = Bun.spawnSync({
      cmd: ["git", "rev-parse", "--show-toplevel"],
      cwd: workspace,
      stdout: "pipe",
      stderr: "pipe",
      signal: this.abortSignal,
    });

    if (gitCheck.exitCode !== 0) {
      return err({
        code: "WORKSPACE_NOT_GIT_REPO",
        agentName: name,
        message: `Workspace '${workspace}' is not a git repository for agent '${name}'.`,
      });
    }

    const repoRoot = gitCheck.stdout.toString().trim();

    const headCheck = Bun.spawnSync({
      cmd: ["git", "rev-parse", "HEAD"],
      cwd: repoRoot,
      stdout: "pipe",
      stderr: "pipe",
      signal: this.abortSignal,
    });
    if (headCheck.exitCode !== 0) {
      return err({
        code: "WORKTREE_CREATION_FAILED",
        agentName: name,
        message: `Could not resolve HEAD for agent '${name}': ${headCheck.stderr.toString()}`,
      });
    }
    const baseCommit = headCheck.stdout.toString().trim();

    const branchName = `sam/agent-${name}-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
    const root = this.options.root
      ? path.resolve(repoRoot, this.options.root)
      : os.tmpdir();

    try {
      fs.mkdirSync(root, { recursive: true });
    } catch (error) {
      return err({
        code: "CAPABILITY_ERROR",
        agentName: name,
        capability: "vcs",
        message: `Cannot create worktree root '${root}' for agent '${name}': ${error instanceof Error ? error.message : String(error)}`,
      });
    }

    const worktreePath = path.join(root, `sam-worktree-${crypto.randomUUID()}`);
    const baseRef = this.options.base ?? "HEAD";

    const gitWorktreeAdd = Bun.spawnSync({
      cmd: [
        "git",
        "worktree",
        "add",
        "-b",
        branchName,
        worktreePath,
        baseRef,
      ],
      cwd: repoRoot,
      stdout: "pipe",
      stderr: "pipe",
      signal: this.abortSignal,
    });

    if (gitWorktreeAdd.exitCode !== 0) {
      return err({
        code: "WORKTREE_CREATION_FAILED",
        agentName: name,
        message: `Failed to create git worktree for agent '${name}': ${gitWorktreeAdd.stderr.toString()}`,
      });
    }

    this.session = {
      worktreePath,
      branch: branchName,
      repoRoot,
      baseCommit,
    };

    return ok(this.session);
  }
  dispose(keepWorktree: boolean = true): Result<void, AgentError> {
    if (!this.session) {
      return ok(undefined);
    }

    const { worktreePath, branch, repoRoot, baseCommit } = this.session;

    this.session = null;

    if (keepWorktree) {
      return ok(undefined);
    }

    const gitWorktreeRemove = Bun.spawnSync({
      cmd: ["git", "worktree", "remove", "--force", worktreePath],
      cwd: repoRoot,
      stdout: "pipe",
      stderr: "pipe",
    });

    if (gitWorktreeRemove.exitCode !== 0) {
      return err({
        code: "WORKTREE_REMOVAL_FAILED",
        agentName: this.config.name,
        message: `Failed to remove git worktree for agent '${this.config.name}': ${gitWorktreeRemove.stderr.toString()}`,
      });
    }

    // Removing the worktree must never discard the only copy of a commit.
    // Keep the branch when it advanced past the base, and delete it only when
    // it still points at the commit the worktree started from.
    const ahead = Bun.spawnSync({
      cmd: ["git", "rev-list", "--count", `${baseCommit}..${branch}`],
      cwd: repoRoot,
      stdout: "pipe",
      stderr: "pipe",
    });
    const commitCount = Number.parseInt(ahead.stdout.toString().trim(), 10);
    if (ahead.exitCode !== 0 || !Number.isFinite(commitCount) || commitCount > 0) {
      return ok(undefined);
    }

    Bun.spawnSync({
      cmd: ["git", "branch", "-D", branch],
      cwd: repoRoot,
      stdout: "pipe",
      stderr: "pipe",
    });

    // Note: We don't check the exit code of branch deletion because it might fail if the branch is already deleted or if there are unmerged changes. We proceed to remove the worktree regardless.

    return ok(undefined);
  }
}

/**
 * Creates a WorktreeManager for the given agent configuration.
 * @param config The local agent configuration.
 * @returns A WorktreeManager instance.
 */
export function createWorktreeManager(
  config: LocalAgentConfig,
  abortSignal?: AbortSignal,
  options: WorktreeOptions = {},
): WorktreeManager {
  return new WorktreeManager(config, abortSignal, options);
}
