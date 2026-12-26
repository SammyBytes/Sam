/**
 * One worktree for a whole run (`vcs { share: run }`): every agent and check sees what the earlier ones did.
 *
 * @remarks
 * Each agent that may write leaves one commit, so the run can be read step by step and write scope is judged
 * from where that agent started. The user's working copy is never written to. The worktree and its branch are
 * left in place when the run ends: they are the result.
 */
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, realpathSync, statSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import { INSTALLED, type IgnoredSnapshot } from "./ignoredFiles";
import { discardGuarded, isSensitivePath, snapshotGuarded } from "./writeScope";

/** Git names a folder in full; on Windows only the native call also expands short names such as `RUNNER~1`. */
const realpath = (folder: string): string => realpathSync.native(folder);

/** Subject of the commit holding what the user had not committed. Hosts diff from it. */
export const STARTING_POINT = "sam: starting point";

const IDENTITY = ["-c", "user.name=Sam", "-c", "user.email=sam@localhost"];

interface Copy {
  repoRoot: string;
  worktreePath: string;
  branch: string;
  /** Commit the copy was made from. */
  baseCommit: string;
}

/** A copy held still so it can be published. */
export interface LentCopy extends Copy {
  /** True when its history holds work the user had not committed. */
  carriesUnsavedWork(): boolean;
  /** Files the agents' commits change. */
  changedFiles(): string[];
  reset(): void;
}

/** What one agent gets while it holds the shared worktree. */
export interface SharedTurn {
  /** Root of the copy, where the agent runs: the same as with a worktree of its own. */
  workspace: string;
  worktreePath: string;
  branch: string;
  /** Commit this turn started from. */
  baseCommit: string;
  /** Guarded ignored files already in the copy when the turn started. */
  baseline?: IgnoredSnapshot;
  /** What changed since the turn started, for a copy that git does not keep. */
  changedPaths?: () => string[];
  /** Records the agent's changes (or drops them) and lets the next one in. */
  finish(keep: boolean): void;
}

function git(cwd: string, args: string[], input?: Uint8Array): { ok: boolean; out: Uint8Array; why: string } {
  const done = Bun.spawnSync({ cmd: ["git", ...args], cwd, stdin: input ?? "ignore", stdout: "pipe", stderr: "pipe" });
  return { ok: done.exitCode === 0, out: new Uint8Array(done.stdout), why: done.stderr.toString().trim() };
}

const line = (cwd: string, args: string[]): string | undefined => {
  const done = git(cwd, args);
  return done.ok ? new TextDecoder().decode(done.out).trim() : undefined;
};

/** Every copy of this process, so `check` can run where the agents' work is. */
export const live = new Set<Map<string, Pick<Copy, "repoRoot" | "worktreePath">>>();

/**
 * The folder a `check` should use: inside the shared copy when its repository has one.
 *
 * @remarks
 * With two runs sharing copies of the same repository in one process there is no telling which is meant, so
 * the folder is left as it is.
 */
export function inSharedCopy(cwd: string): string {
  if (live.size === 0) return cwd;
  const folder = existsSync(cwd) ? realpath(cwd) : cwd;
  const found = [...live].flatMap((copies) => [...copies.values()]).filter((copy) => folder === copy.repoRoot || folder.startsWith(copy.repoRoot + path.sep));
  return found.length === 1 ? path.join(found[0]!.worktreePath, path.relative(found[0]!.repoRoot, folder)) : cwd;
}

export { INSTALLED };

function link(target: string, at: string): void {
  if (process.platform !== "win32") symlinkSync(target, at);
  // Windows lets anyone make a junction to a folder, but not a link to a file
  else if (statSync(target).isDirectory()) symlinkSync(target, at, "junction");
  else copyFileSync(target, at);
}

/**
 * A real folder holding a link to each installed package: ignore rules such as `node_modules/` still match it,
 * and nothing new lands in the project's own. The project's packages that are linked there (a monorepo) are
 * pointed at the copy, so what the agents changed is what gets used.
 */
export function mirror(from: string, to: string, repoRoot: string, worktreePath: string): void {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const at = path.join(to, entry.name);
    try {
      if (existsSync(at)) continue;
      if (entry.isSymbolicLink()) {
        const target = realpath(source);
        const inside = path.relative(repoRoot, target);
        const ours = !inside.startsWith("..") && !path.isAbsolute(inside) && !inside.split(path.sep).some((part) => INSTALLED.has(part));
        link(ours ? path.join(worktreePath, inside) : target, at);
      } else if (entry.isDirectory() && entry.name.startsWith("@")) mirror(source, at, repoRoot, worktreePath);
      else link(source, at);
    } catch {
      // a broken link in the project's own folder is left out
    }
  }
}

function linkInstalled(repoRoot: string, worktreePath: string): void {
  const ignored = git(repoRoot, ["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"]);
  if (!ignored.ok) return;
  for (const folder of new TextDecoder().decode(ignored.out).split("\0")) {
    if (!folder.endsWith("/") || !INSTALLED.has(path.basename(folder))) continue;
    // only next to code the copy actually has
    if (existsSync(path.join(worktreePath, path.dirname(folder)))) mirror(path.join(repoRoot, folder), path.join(worktreePath, folder), repoRoot, worktreePath);
  }
}

/** Brings tracked and untracked work that is not committed yet into the copy, as its first commit. */
function carry(repoRoot: string, worktreePath: string): string | undefined {
  const patch = git(repoRoot, ["diff", "HEAD", "--binary"]);
  if (!patch.ok) return patch.why;
  if (patch.out.length > 0) {
    const applied = git(worktreePath, ["apply", "--whitespace=nowarn", "-"], patch.out);
    if (!applied.ok) return applied.why;
  }
  const untracked = git(repoRoot, ["ls-files", "--others", "--exclude-standard", "-z"]);
  if (!untracked.ok) return untracked.why;
  for (const file of new TextDecoder().decode(untracked.out).split("\0").filter(Boolean)) {
    // a nested repository is not ours to copy, and secrets do not belong in a commit
    if (file.endsWith("/") || isSensitivePath(file)) continue;
    try {
      const to = path.join(worktreePath, file);
      mkdirSync(path.dirname(to), { recursive: true });
      const from = path.join(repoRoot, file);
      if (lstatSync(from).isSymbolicLink()) symlinkSync(readlinkSync(from), to);
      else copyFileSync(from, to);
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
  return commit(worktreePath, STARTING_POINT);
}

/** Commits everything in the copy, if anything changed. Returns why it could not. */
function commit(worktreePath: string, subject: string): string | undefined {
  const added = git(worktreePath, ["add", "-A"]);
  if (!added.ok) return added.why;
  if (git(worktreePath, ["diff", "--cached", "--quiet"]).ok) return undefined;
  const done = git(worktreePath, [...IDENTITY, "commit", "-q", "--no-verify", "--no-gpg-sign", "-m", subject]);
  return done.ok ? undefined : done.why;
}

/** Forgets what is in the copy and not committed. Ignored files (caches, installs) stay. */
function reset(worktreePath: string, to: string): void {
  git(worktreePath, ["reset", "-q", "--hard", to]);
  git(worktreePath, ["clean", "-qfd"]);
}

/** Returns why the guarded files could not be removed. */
function discard(worktreePath: string, to: string, baseline: IgnoredSnapshot): string | undefined {
  // reset first, so the ignore rules are the ones the baseline was taken with
  reset(worktreePath, to);
  try {
    discardGuarded(worktreePath, baseline);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** The shared worktrees of one runtime instance. */
export class SharedWorktrees {
  private readonly copies = new Map<string, Copy>();
  /** Why a copy takes no more turns, by its path: the next baseline would excuse what was left in it. */
  private readonly unclean = new Map<string, string>();
  private queue: Promise<void> = Promise.resolve();

  /** Waits until no other agent is using the copy, creating it on first use. */
  async turn(agentName: string, workspace: string, options: { root?: string; base?: string; writes: boolean }): Promise<Result<SharedTurn, AgentError>> {
    const release = await this.wait();

    const opened = this.open(agentName, workspace, options);
    if (!opened.ok) {
      release();
      return opened;
    }
    const copy = opened.value;
    const left = this.unclean.get(copy.worktreePath);
    if (left !== undefined) {
      release();
      const message = `The shared copy '${copy.worktreePath}' takes no more turns, because files a turn left there could not be removed: ${left}`;
      return err({ code: "WRITE_SCOPE_CHECK_FAILED", agentName, workspace: copy.worktreePath, message });
    }
    // whatever a check left behind is not the next agent's doing
    reset(copy.worktreePath, "HEAD");
    const baseCommit = line(copy.worktreePath, ["rev-parse", "HEAD"])!;
    const baseline = snapshotGuarded(copy.worktreePath, agentName);
    if (!baseline.ok) {
      release();
      return baseline;
    }
    let finished = false;
    return ok({
      workspace: copy.worktreePath,
      worktreePath: copy.worktreePath,
      branch: copy.branch,
      baseCommit,
      baseline: baseline.value,
      finish: (keep: boolean) => {
        if (finished) return;
        finished = true;
        try {
          if (keep && options.writes && commit(copy.worktreePath, `sam: ${agentName}`) === undefined) return;
          // not thrown: the turn already has a result, which must reach the caller
          const why = discard(copy.worktreePath, baseCommit, baseline.value);
          if (why !== undefined) this.unclean.set(copy.worktreePath, why);
        } finally {
          release();
        }
      },
    });
  }

  /** Every copy of the run, with no agent working in them until `release`. */
  async lend(): Promise<{ copies: LentCopy[]; release: () => void }> {
    const release = await this.wait();
    const copies = [...this.copies.values()].map((copy) => {
      reset(copy.worktreePath, "HEAD");
      return {
        ...copy,
        carriesUnsavedWork: () => line(copy.worktreePath, ["log", "--format=%s", `${copy.baseCommit}..HEAD`])?.split("\n").includes(STARTING_POINT) ?? true,
        changedFiles: () => line(copy.worktreePath, ["diff", "--name-only", copy.baseCommit, "HEAD"])?.split("\n").filter(Boolean) ?? [],
        reset: () => reset(copy.worktreePath, "HEAD"),
      };
    });
    return { copies, release };
  }

  /** One holder of the copies at a time. */
  private async wait(): Promise<() => void> {
    let release!: () => void;
    const mine = new Promise<void>((resolve) => (release = resolve));
    const before = this.queue;
    this.queue = before.then(() => mine);
    await before;
    return release;
  }

  private open(agentName: string, workspace: string, options: { root?: string; base?: string }): Result<Copy, AgentError> {
    if (!existsSync(workspace)) {
      return err({ code: "WORKSPACE_NOT_FOUND", agentName, workspace: path.resolve(workspace), message: `Workspace '${path.resolve(workspace)}' does not exist for agent '${agentName}'.` });
    }
    const real = realpath(workspace);
    const top = line(real, ["rev-parse", "--show-toplevel"]);
    if (!top) return err({ code: "WORKSPACE_NOT_GIT_REPO", agentName, message: `Workspace '${workspace}' is not a git repository for agent '${agentName}'.` });
    const repoRoot = realpath(top);
    const failed = (why: string): Result<never, AgentError> => err({ code: "WORKTREE_CREATION_FAILED", agentName, message: `Failed to create the shared git worktree for agent '${agentName}': ${why}` });

    let copy = this.copies.get(repoRoot);
    if (!copy) {
      const root = options.root ? path.resolve(repoRoot, options.root) : os.tmpdir();
      const branch = `sam/run-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      mkdirSync(root, { recursive: true });
      const worktreePath = path.join(realpath(root), `sam-worktree-${crypto.randomUUID()}`);
      const added = git(repoRoot, ["worktree", "add", "-q", "-b", branch, worktreePath, options.base ?? "HEAD"]);
      if (!added.ok) return failed(added.why);
      const baseCommit = line(worktreePath, ["rev-parse", "HEAD"])!;
      // a copy of another commit is asked for as it is: only a copy of HEAD takes the unsaved work
      const why = options.base === undefined ? carry(repoRoot, worktreePath) : undefined;
      if (why !== undefined) {
        git(repoRoot, ["worktree", "remove", "--force", worktreePath]);
        git(repoRoot, ["branch", "-D", branch]);
        return failed(why);
      }
      linkInstalled(repoRoot, worktreePath);
      copy = { repoRoot, worktreePath, branch, baseCommit };
      this.copies.set(repoRoot, copy);
      live.add(this.copies);
    }
    return ok(copy);
  }

  /** Stops pointing checks at the copies. The copies themselves stay on disk. */
  dispose(): void {
    live.delete(this.copies);
  }
}
