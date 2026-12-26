import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runnerAdapters } from "../../adapters/registry";
import { SharedWorktrees } from "../worktree/sharedWorktree";
import { executeRunner } from "./executeRunner";

const made: string[] = [];
const all: SharedWorktrees[] = [];
const restores: (() => void)[] = [];

afterEach(() => {
  restores.splice(0).forEach((restore) => restore());
  all.splice(0).forEach((shared) => shared.dispose());
  made.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true }));
});

function repo(): string {
  const folder = realpathSync(mkdtempSync(path.join(os.tmpdir(), "sam-ignored-")));
  made.push(folder);
  const git = (...args: string[]) => Bun.spawnSync({ cmd: ["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd: folder });
  git("init", "-q");
  writeFileSync(path.join(folder, ".gitignore"), ".env\n");
  git("add", "-A");
  git("commit", "-qm", "first");
  return folder;
}

/** A run whose shared copy already holds an ignored `.env`, as an earlier check could leave it. */
async function runHoldingSecret(folder: string): Promise<SharedWorktrees> {
  const shared = new SharedWorktrees();
  all.push(shared);
  const earlier = await shared.turn("Earlier", folder, { writes: true });
  if (!earlier.ok) throw new Error(earlier.error.message);
  made.push(earlier.value.worktreePath);
  writeFileSync(path.join(earlier.value.workspace, ".env"), "OLD=1\n");
  earlier.value.finish(true);
  return shared;
}

/** The mock agent runs `script` inside its copy instead of only answering. */
function agentDoes(script: string): void {
  const spy = spyOn(runnerAdapters.get("mock")!, "buildArgs").mockReturnValue(["-e", script]);
  restores.push(() => spy.mockRestore());
}

function runWriter(folder: string, shared: SharedWorktrees) {
  const agent = { name: "Writer", runner: "mock", workspace: folder, allowWrites: true, allowPaths: "**" };
  return executeRunner(agent, "hi", undefined, { shared }, [{ name: "Copy", kind: "vcs", provider: "git", mode: "worktree", share: "run" }]);
}

describe("ignored sensitive files in a copy that already has some", () => {
  test("are not blamed on an agent that left them alone", async () => {
    const folder = repo();
    const shared = await runHoldingSecret(folder);
    agentDoes(`console.log("done")`);

    const result = await runWriter(folder, shared);

    expect(result.ok).toBe(true);
  });

  test("are refused once the agent changes them", async () => {
    const folder = repo();
    const shared = await runHoldingSecret(folder);
    agentDoes(`require("node:fs").writeFileSync(".env", "CHANGED=12345\\n"); console.log("done")`);

    const result = await runWriter(folder, shared);

    expect(result.ok ? "" : result.error.code).toBe("WRITE_SCOPE_VIOLATION");
  });
});
