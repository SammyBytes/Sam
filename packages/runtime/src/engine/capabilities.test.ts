import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { createRuntime } from "./index";
import type { LocalAgentConfig } from "./agents/agentConfig";
import type { CapabilityConfig } from "./capabilities";

const tempDirs: string[] = [];

function run(cwd: string, args: string[]) {
  return Bun.spawnSync({
    cmd: ["git", ...args],
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
}

function makeRepo(): string {  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-capability-test-"));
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

function addScript(repo: string, name: string, body: string): void {
  fs.writeFileSync(path.join(repo, name), body);
  expect(run(repo, ["add", name]).exitCode).toBe(0);
  expect(run(repo, ["commit", "-m", `add ${name}`]).exitCode).toBe(0);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("attaches the worktree path and branch to the agent result", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-capability-root-"));
  tempDirs.push(root);

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "none",
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");

  expect(result.vcs?.branch).toStartWith("sam/agent-Fixer-");
  expect(fs.existsSync(result.vcs!.path)).toBe(true);

  expect(run(repo, ["worktree", "remove", "--force", result.vcs!.path]).exitCode).toBe(0);
  expect(run(repo, ["branch", "-D", result.vcs!.branch]).exitCode).toBe(0);
});

test("runs verify commands inside the worktree before returning success", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-verify-root-"));
  tempDirs.push(root);
  addScript(
    repo,
    "verify-ok.js",
    `require('node:fs').writeFileSync('verify-marker.txt','ok');\n`,
  );

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "none",
    verify: ["bun verify-ok.js"],
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");

  expect(fs.existsSync(path.join(result.vcs!.path, "verify-marker.txt"))).toBe(
    true,
  );
  expect(fs.existsSync(path.join(repo, "verify-marker.txt"))).toBe(false);

  expect(
    run(repo, ["worktree", "remove", "--force", result.vcs!.path]).exitCode,
  ).toBe(0);
  expect(run(repo, ["branch", "-D", result.vcs!.branch]).exitCode).toBe(0);
});

test("rejects a run whose verify command fails and keeps the worktree", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-verify-root-"));
  tempDirs.push(root);
  addScript(repo, "verify-fail.js", `process.exit(7);\n`);

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "none",
    verify: ["bun verify-fail.js"],
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected a rejected result");

  expect(result.error.code).toBe("CAPABILITY_ERROR");
  if (result.error.code !== "CAPABILITY_ERROR") return;

  expect(result.error.outcome).toBe("rejected");
  expect(result.error.exit_code).toBe(7);
  expect(result.error.command).toBe("bun verify-fail.js");
  expect(typeof result.error.output_tail).toBe("string");
  expect(result.error.worktree?.branch).toStartWith("sam/agent-Fixer-");
  expect(fs.existsSync(result.error.worktree!.path)).toBe(true);

  expect(
    run(repo, [
      "worktree",
      "remove",
      "--force",
      result.error.worktree!.path,
    ]).exitCode,
  ).toBe(0);
  expect(
    run(repo, ["branch", "-D", result.error.worktree!.branch]).exitCode,
  ).toBe(0);
});

test("reports a missing capability instead of running the agent", async () => {
  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: os.tmpdir(),
    capabilities: ["Missing"],
  };

  const runtime = createRuntime([agent]);
  const result = await runtime.use("Fixer", "fix it", z.object({}));

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe("CAPABILITY_MISSING");
});
