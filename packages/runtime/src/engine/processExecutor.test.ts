import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LocalAgentConfig } from "./agents/agentConfig";
import { agentExecute } from "./processExecutor";
import { createRunnerSupervisor } from "./runnerSupervisor";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-process-test-"));
  tempDirs.push(dir);
  return dir;
}

function agent(workspace: string): LocalAgentConfig {
  return { name: "TestAgent", runner: "opencode", workspace };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("sets PWD to the workspace that the process runs in", async () => {
  const workspace = tempDir();

  const result = await agentExecute(agent(workspace), "sh", ["-c", "echo $PWD"]);

  expect(result.ok).toBe(true);
  if (result.ok) expect(result.value).toBe(workspace);
});

test("returns WORKSPACE_NOT_FOUND with the resolved path when the workspace is missing", async () => {
  const missing = path.join(tempDir(), "missing");
  const relative = path.relative(process.cwd(), missing);

  const result = await agentExecute(agent(relative), "sh", ["-c", "true"]);

  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("WORKSPACE_NOT_FOUND");
    if (result.error.code !== "WORKSPACE_NOT_FOUND") {
      throw new Error("unreachable");
    }
    expect(result.error.workspace).toBe(missing);
    expect(result.error.message).toContain(missing);
  }
});

test("returns an execution error naming a missing binary's resolved path", async () => {
  const workspace = tempDir();
  const binary = path.relative(
    process.cwd(),
    path.join(workspace, `missing-binary-${crypto.randomUUID()}`),
  );
  const resolvedBinary = path.resolve(binary);

  const result = await agentExecute(agent(workspace), binary, []);

  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("EXECUTION_ERROR");
    expect(result.error.message).toContain(resolvedBinary);
    expect(result.error.stderr).toContain(resolvedBinary);
  }
});

test("removes environment keys overridden with undefined", async () => {
  process.env.SAM_PROCESS_TEST_SECRET = "leaked";

  const result = await agentExecute(
    agent(tempDir()),
    "sh",
    ["-c", "echo ${SAM_PROCESS_TEST_SECRET:-missing}"],
    undefined,
    { SAM_PROCESS_TEST_SECRET: undefined },
  );

  delete process.env.SAM_PROCESS_TEST_SECRET;

  expect(result.ok).toBe(true);
  if (result.ok) expect(result.value).toBe("missing");
});

test("kills a timed-out process group, including grandchildren", async () => {
  const workspace = tempDir();
  const pidFile = path.join(workspace, "grandchild.pid");
  const script = path.join(workspace, "spawner.mjs");
  fs.writeFileSync(
    script,
    [
      'import { spawn } from "node:child_process";',
      'import { writeFileSync } from "node:fs";',
      'const child = spawn(process.execPath, ["-e", "await Bun.sleep(30000)"], { stdio: "ignore" });',
      'writeFileSync(process.env.SAM_PID_FILE, String(child.pid));',
      "await new Promise(() => {});",
    ].join("\n"),
  );

  const result = await agentExecute(
    { ...agent(workspace), timeout: 300 },
    process.execPath,
    [script],
    undefined,
    { SAM_PID_FILE: pidFile },
  );

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe("TIMEOUT_ERROR");

  await Bun.sleep(100);
  const grandchild = Number(fs.readFileSync(pidFile, "utf8"));
  expect(isAlive(grandchild)).toBe(false);
});

test("kills the process group when the supervisor signal aborts", async () => {
  const workspace = tempDir();
  const pidFile = path.join(workspace, "aborted.pid");
  const script = path.join(workspace, "spawner-abort.mjs");
  fs.writeFileSync(
    script,
    [
      'import { spawn } from "node:child_process";',
      'import { writeFileSync } from "node:fs";',
      'const child = spawn(process.execPath, ["-e", "await Bun.sleep(30000)"], { stdio: "ignore" });',
      'writeFileSync(process.env.SAM_PID_FILE, String(child.pid));',
      "await new Promise(() => {});",
    ].join("\n"),
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 200);

  try {
    const result = await agentExecute(
      agent(workspace),
      process.execPath,
      [script],
      { signal: controller.signal },
      { SAM_PID_FILE: pidFile },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toContain("aborted");
  } finally {
    clearTimeout(timer);
  }

  await Bun.sleep(100);
  const grandchild = Number(fs.readFileSync(pidFile, "utf8"));
  expect(isAlive(grandchild)).toBe(false);
});

test("tracks the child in the supervisor and releases it afterwards", async () => {
  const workspace = tempDir();
  const runnerSupervisor = createRunnerSupervisor({ maxConcurrentPerRunner: 1 });

  const result = await agentExecute(
    agent(workspace),
    "sh",
    ["-c", "sleep 0.1"],
    { supervisor: runnerSupervisor },
  );

  expect(result.ok).toBe(true);
  expect(runnerSupervisor.size()).toBe(0);
  runnerSupervisor.dispose();
});

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
