import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { executeRunner } from "./agentAction";
import type { LocalAgentConfig } from "./agents/agentConfig";
import type { CapabilityConfig } from "./capabilities";

const APP_ENV_KEYS = [
  "SAM_GITHUB_APP_ID",
  "SAM_GITHUB_APP_PRIVATE_KEY",
  "SAM_GITHUB_APP_PRIVATE_KEY_FILE",
  "SAM_GITHUB_APP_INSTALLATION_ID",
  "SAM_GITHUB_APP_REPOSITORY",
] as const;

const savedAppEnv = new Map<string, string | undefined>();
for (const key of APP_ENV_KEYS) {
  savedAppEnv.set(key, process.env[key]);
}

const tempDirs: string[] = [];

function setBrokenGithubAppEnv(): void {
  process.env.SAM_GITHUB_APP_ID = "123456";
  delete process.env.SAM_GITHUB_APP_PRIVATE_KEY;
  delete process.env.SAM_GITHUB_APP_PRIVATE_KEY_FILE;
  delete process.env.SAM_GITHUB_APP_INSTALLATION_ID;
  delete process.env.SAM_GITHUB_APP_REPOSITORY;
}

function makeRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-agent-action-test-"));
  tempDirs.push(dir);

  for (const args of [
    ["init", "-b", "main"],
    ["config", "user.email", "test@example.com"],
    ["config", "user.name", "Test"],
  ]) {
    expect(
      Bun.spawnSync({ cmd: ["git", ...args], cwd: dir, stdout: "pipe", stderr: "pipe" })
        .exitCode,
    ).toBe(0);
  }
  fs.writeFileSync(path.join(dir, "README.md"), "# test\n");
  expect(
    Bun.spawnSync({
      cmd: ["git", "add", "README.md"],
      cwd: dir,
      stdout: "pipe",
      stderr: "pipe",
    }).exitCode,
  ).toBe(0);
  expect(
    Bun.spawnSync({
      cmd: ["git", "commit", "-m", "initial"],
      cwd: dir,
      stdout: "pipe",
      stderr: "pipe",
    }).exitCode,
  ).toBe(0);

  return dir;
}

afterEach(() => {
  for (const [key, value] of savedAppEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rejects a model outside allowedModels before running the binary", async () => {
  const agent: LocalAgentConfig = {
    name: "AllowedModelReviewer",
    runner: "mock",
    workspace: ".",
    model: "opus",
    allowedModels: "sonnet, haiku",
  };

  const result = await executeRunner(agent, "hello");

  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("MODEL_NOT_ALLOWED");
    if (result.error.code === "MODEL_NOT_ALLOWED") {
      expect(result.error.allowedModels).toEqual(["sonnet", "haiku"]);
    }
  }
});

test("local-only agents ignore configured GitHub App credentials", async () => {
  setBrokenGithubAppEnv();
  const agent: LocalAgentConfig = {
    name: "LocalOnly",
    runner: "mock",
    workspace: ".",
  };

  const result = await executeRunner(agent, "hello");

  expect(result.ok).toBe(true);
});

test("unused forge capabilities do not trigger GitHub App resolution", async () => {
  setBrokenGithubAppEnv();
  const agent: LocalAgentConfig = {
    name: "LocalWithForge",
    runner: "mock",
    workspace: ".",
    capabilities: ["Origin"],
  };
  const forge: CapabilityConfig = {
    name: "Origin",
    kind: "forge",
    provider: "github",
    auth: "app",
  };

  const result = await executeRunner(agent, "hello", undefined, undefined, [
    forge,
  ]);

  expect(result.ok).toBe(true);
});

test("publishing a pull request with auth: app still requires GitHub App credentials", async () => {
  setBrokenGithubAppEnv();
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-agent-action-root-"));
  tempDirs.push(root);
  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree", "Origin"],
  };
  const vcs: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    base: "main",
    publish: "pr",
  };
  const forge: CapabilityConfig = {
    name: "Origin",
    kind: "forge",
    provider: "github",
    auth: "app",
    repository: "owner/repo",
  };

  const result = await executeRunner(agent, "hello", undefined, undefined, [
    vcs,
    forge,
  ]);

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe("GITHUB_APP_AUTH_FAILED");
});
