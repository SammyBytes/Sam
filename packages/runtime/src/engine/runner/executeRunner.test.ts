import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { SharedWorktrees } from "../worktree/sharedWorktree";
import { executeRunner } from "./executeRunner";

const folder = realpathSync(mkdtempSync(path.join(os.tmpdir(), "sam-run-")));
const shared = new SharedWorktrees();
const git = (...args: string[]) => Bun.spawnSync({ cmd: ["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd: folder });

git("init", "-q");
writeFileSync(path.join(folder, "a.txt"), "one\n");
git("add", "-A");
git("commit", "-qm", "first");

afterAll(() => {
  shared.dispose();
  rmSync(folder, { recursive: true, force: true });
});

describe("executeRunner", () => {
  test("does not run an agent without the tools it was given", async () => {
    const result = await executeRunner({ name: "M", runner: "mock", workspace: folder, capabilities: ["Hub.read"] }, "hi");

    expect(result.ok ? "" : result.error.code).toBe("RUNNER_NOT_SUPPORTED");
  });

  test("never publishes from the copy a run shares", async () => {
    // there is no remote: a push would fail the call
    const result = await executeRunner({ name: "M", runner: "mock", workspace: folder }, "hi", undefined, { shared }, [
      { name: "Copy", kind: "vcs", provider: "git", mode: "worktree", share: "run", publish: "push" },
    ]);

    expect(result.ok).toBe(true);
  });
});
