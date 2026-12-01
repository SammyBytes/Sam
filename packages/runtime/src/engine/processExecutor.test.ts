import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LocalAgentConfig } from "./agents/agentConfig";
import { agentExecute } from "./processExecutor";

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
