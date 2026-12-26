import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { RetryInfo } from "../events";
import { createRuntime } from "./index";

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const temp = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-verify-"));
  made.push(dir);
  return dir;
};

/** A repository whose check counts its runs and passes from the given one on. */
function repository(passesAt: number): { repo: string; runs: () => number } {
  const repo = temp();
  const counter = path.join(temp(), "runs");
  fs.writeFileSync(
    path.join(repo, "check.js"),
    `const fs = require("fs"); fs.appendFileSync(${JSON.stringify(counter)}, "x");
if (fs.readFileSync(${JSON.stringify(counter)}, "utf8").length < ${passesAt}) { console.log("boom: expected 2, got 3"); process.exit(1); }`,
  );
  for (const args of [["init", "-b", "main"], ["add", "-A"], ["-c", "user.email=t@example.com", "-c", "user.name=T", "commit", "-m", "init"]]) {
    expect(Bun.spawnSync({ cmd: ["git", ...args], cwd: repo }).exitCode).toBe(0);
  }
  return { repo, runs: () => fs.readFileSync(counter, "utf8").length };
}

function ask(repo: string, verifyRetries: number | undefined, extra: { maxInputChars?: number } = {}) {
  const runtime = createRuntime(
    [{ name: "Fixer", runner: "mock", workspace: repo, capabilities: ["W"], ...extra }],
    [],
    {},
    [{ name: "W", kind: "vcs", provider: "git", mode: "worktree", root: temp(), verify: ["bun check.js"], verifyRetries }],
  );
  const retries: RetryInfo[] = [];
  return { retries, result: runtime.useUnsafe("Fixer", "Fix the sum", { onRetry: (info) => retries.push(info) }) };
}

test("hands the failure back to the agent until verify passes", async () => {
  const { repo, runs } = repository(3);
  const { result, retries } = ask(repo, 2);
  const answer = await result;

  // the mock repeats its prompt, so the answer shows what the last attempt was told
  expect(answer).toMatchObject({ ok: true });
  expect(JSON.stringify(answer)).toContain("boom: expected 2, got 3");
  expect(JSON.stringify(answer)).toContain("Fix the sum");
  expect(runs()).toBe(3);
  expect(retries.map((info) => [info.attempt, info.reason])).toEqual([
    [1, "verify failed: bun check.js"],
    [2, "verify failed: bun check.js"],
  ]);
});

test("gives up with the verification error once the retries are used", async () => {
  const { repo, runs } = repository(9);
  const { result } = ask(repo, 1);

  expect(await result).toMatchObject({ ok: false, error: { code: "CAPABILITY_ERROR", exit_code: 1 } });
  expect(runs()).toBe(2);
});

test("does not retry unless asked to", async () => {
  const { repo, runs } = repository(2);
  const { result, retries } = ask(repo, undefined);

  expect(await result).toMatchObject({ ok: false, error: { code: "CAPABILITY_ERROR" } });
  expect(runs()).toBe(1);
  expect(retries).toEqual([]);
});

test("a retry prompt is held to max_input_chars", async () => {
  const { repo, runs } = repository(2);
  const { result } = ask(repo, 2, { maxInputChars: 50 });

  expect(await result).toMatchObject({ ok: false, error: { code: "INPUT_TOO_LARGE" } });
  expect(runs()).toBe(1);
});

test("what the command printed goes through data protection before the model sees it", async () => {
  const { repo, runs } = repository(2);
  const runtime = createRuntime(
    [{ name: "Fixer", runner: "mock", workspace: repo, capabilities: ["W"] }],
    [],
    {
      protector: async (text) => {
        if (text.includes("boom")) throw new Error("down");
        return { text };
      },
    },
    [{ name: "W", kind: "vcs", provider: "git", mode: "worktree", root: temp(), verify: ["bun check.js"], verifyRetries: 2 }],
  );

  expect(await runtime.useUnsafe("Fixer", "Fix the sum")).toMatchObject({ ok: false, error: { code: "DATA_PROTECTION_FAILED" } });
  expect(runs()).toBe(1);
});
