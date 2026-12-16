import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LocalAgentConfig } from "../agents/agentConfig";
import { createWorktreeManager } from "./worktreeManager";

const tempDirs: string[] = [];

function run(cwd: string, args: string[]) {
  return Bun.spawnSync({
    cmd: ["git", ...args],
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
}

function makeRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-worktree-test-"));
  tempDirs.push(dir);

  expect(run(dir, ["init", "-b", "main"]).exitCode).toBe(0);
  expect(run(dir, ["config", "user.email", "test@example.com"]).exitCode).toBe(
    0,
  );
  expect(run(dir, ["config", "user.name", "Test"]).exitCode).toBe(0);
  fs.writeFileSync(path.join(dir, "README.md"), "# test\n");
  expect(run(dir, ["add", "README.md"]).exitCode).toBe(0);
  expect(run(dir, ["commit", "-m", "initial"]).exitCode).toBe(0);

  return dir;
}

function branchExists(repo: string, branch: string): boolean {
  return (
    run(repo, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])
      .exitCode === 0
  );
}

function config(workspace: string): LocalAgentConfig {
  return {
    name: "TestAgent",
    runner: "mock",
    workspace,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("WorktreeManager", () => {
  test("does not create a worktree without mode: worktree", async () => {
    const repo = makeRepo();
    const manager = createWorktreeManager(config(repo));

    const result = await manager.prepare();

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBeNull();
  });

  test("creates an isolated worktree and branch, then removes both on discard", async () => {
    const repo = makeRepo();
    const manager = createWorktreeManager(config(repo), undefined, {
      mode: "worktree",
    });

    const prepared = await manager.prepare();
    expect(prepared.ok).toBe(true);
    if (!prepared.ok || !prepared.value) throw new Error("Expected a session");

    const { worktreePath, branch } = prepared.value;
    expect(fs.existsSync(worktreePath)).toBe(true);
    expect(branchExists(repo, branch)).toBe(true);

    // The worktree starts at HEAD and can be modified independently.
    fs.writeFileSync(path.join(worktreePath, "work.txt"), "agent output\n");
    expect(fs.existsSync(path.join(repo, "work.txt"))).toBe(false);

    const disposed = manager.dispose(false);
    expect(disposed.ok).toBe(true);
    expect(fs.existsSync(worktreePath)).toBe(false);
    expect(branchExists(repo, branch)).toBe(false);
  });

  test("keeps the worktree and branch when dispose(true) is used", async () => {
    const repo = makeRepo();
    const manager = createWorktreeManager(config(repo), undefined, {
      mode: "worktree",
    });

    const prepared = await manager.prepare();
    if (!prepared.ok || !prepared.value) throw new Error("Expected a session");

    const { worktreePath, branch } = prepared.value;

    const disposed = manager.dispose(true);
    expect(disposed.ok).toBe(true);
    expect(fs.existsSync(worktreePath)).toBe(true);
    expect(branchExists(repo, branch)).toBe(true);

    // Clean up the kept worktree and branch so the temp repo can be deleted.
    expect(run(repo, ["worktree", "remove", "--force", worktreePath]).exitCode).toBe(
      0,
    );
    expect(run(repo, ["branch", "-D", branch]).exitCode).toBe(0);
  });

  test("keeps a branch with commits when the worktree is discarded", async () => {
    const repo = makeRepo();
    const manager = createWorktreeManager(config(repo), undefined, {
      mode: "worktree",
    });

    const prepared = await manager.prepare();
    if (!prepared.ok || !prepared.value) throw new Error("Expected a session");

    const { worktreePath, branch } = prepared.value;
    fs.writeFileSync(path.join(worktreePath, "work.txt"), "agent output\n");
    expect(run(worktreePath, ["add", "work.txt"]).exitCode).toBe(0);
    expect(run(worktreePath, ["commit", "-m", "agent work"]).exitCode).toBe(0);

    const disposed = manager.dispose(false);
    expect(disposed.ok).toBe(true);
    expect(fs.existsSync(worktreePath)).toBe(false);
    expect(branchExists(repo, branch)).toBe(true);

    // The surviving branch still points at the agent commit.
    const count = run(repo, ["rev-list", "--count", `HEAD..${branch}`]);
    expect(count.stdout.toString().trim()).toBe("1");

    expect(run(repo, ["branch", "-D", branch]).exitCode).toBe(0);
  });

  test("creates the worktree under a declared root and checks out base", async () => {
    const repo = makeRepo();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-worktree-root-"));
    tempDirs.push(root);
    const relativeRoot = path.relative(repo, root);

    const manager = createWorktreeManager(config(repo), undefined, {
      mode: "worktree",
      root: relativeRoot,
    });

    const prepared = await manager.prepare();
    if (!prepared.ok || !prepared.value) throw new Error("Expected a session");

    expect(fs.realpathSync.native(path.dirname(prepared.value.worktreePath))).toBe(
      fs.realpathSync.native(root),
    );
    expect(fs.existsSync(prepared.value.worktreePath)).toBe(true);

    const disposed = manager.dispose(false);
    expect(disposed.ok).toBe(true);
  });

  test("checks out the declared base", async () => {
    const repo = makeRepo();
    const base = run(repo, ["rev-parse", "HEAD"]).stdout.toString().trim();

    fs.writeFileSync(path.join(repo, "README.md"), "# second\n");
    expect(run(repo, ["add", "README.md"]).exitCode).toBe(0);
    expect(run(repo, ["commit", "-m", "second"]).exitCode).toBe(0);

    const manager = createWorktreeManager(config(repo), undefined, {
      mode: "worktree",
      base,
    });
    const prepared = await manager.prepare();
    if (!prepared.ok || !prepared.value) throw new Error("Expected a session");

    const head = run(prepared.value.worktreePath, ["rev-parse", "HEAD"])
      .stdout.toString()
      .trim();
    expect(head).toBe(base);
    expect(manager.dispose(false).ok).toBe(true);
  });

  test("fails with a capability error when the root cannot be created", async () => {
    const repo = makeRepo();
    const file = path.join(repo, "not-a-directory");
    fs.writeFileSync(file, "x");

    const manager = createWorktreeManager(config(repo), undefined, {
      mode: "worktree",
      root: file,
    });

    const result = await manager.prepare();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CAPABILITY_ERROR");
  });

  test("fails when the workspace is not a git repository", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-worktree-test-"));
    tempDirs.push(dir);

    const manager = createWorktreeManager(config(dir), undefined, {
      mode: "worktree",
    });
    const result = await manager.prepare();

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("WORKSPACE_NOT_GIT_REPO");
  });

  test("fails when the workspace does not exist", async () => {
    const manager = createWorktreeManager(
      config(path.join(os.tmpdir(), `missing-${crypto.randomUUID()}`)),
      undefined,
      { mode: "worktree" },
    );
    const result = await manager.prepare();

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("WORKSPACE_NOT_FOUND");
  });
});
