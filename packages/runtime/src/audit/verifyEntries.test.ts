import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MAX_OUTPUT_TAIL } from "../builtins/check";
import { createRuntime } from "../engine";
import type { RuntimeOptions } from "../engine/options";
import { createAuditLog } from "./log";

const SECRET = "Zq7Kp2Xw9Lm4Rt6Vb1Nc";

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function temp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-audit-verify-"));
  made.push(dir);
  return dir;
}

function repository(scripts: Record<string, string>): string {
  const repo = temp();
  for (const [name, script] of Object.entries(scripts)) fs.writeFileSync(path.join(repo, name), script);
  for (const args of [["init", "-b", "main"], ["add", "-A"], ["-c", "user.email=t@example.com", "-c", "user.name=T", "commit", "--allow-empty", "-m", "init"]]) {
    expect(Bun.spawnSync({ cmd: ["git", ...args], cwd: repo }).exitCode).toBe(0);
  }
  return repo;
}

/** A script that fails the first time with exit code 3, then passes. */
function failsOnce(): string {
  const marker = JSON.stringify(path.join(temp(), "ran"));
  return `const fs = require("fs");
if (!fs.existsSync(${marker})) { fs.writeFileSync(${marker}, ""); process.exit(3); }`;
}

/** Stands for a data protector that knows one secret, and remembers what it was shown. */
function protector(seen: string[] = []): RuntimeOptions["protector"] {
  return async (text) => {
    seen.push(text);
    return {
      text: text.replaceAll(SECRET, "<secret_1>"),
      replacements: text.includes(SECRET) ? { "<secret_1>": SECRET } : {},
    };
  };
}

function recording(content = false) {
  const lines: string[] = [];
  const audit = createAuditLog(async (line) => void lines.push(line), "r", content);
  return { lines, audit };
}

function ask(repo: string, verify: string[], options: RuntimeOptions, verifyRetries?: number) {
  const runtime = createRuntime(
    [{ name: "Fixer", runner: "mock", workspace: repo, capabilities: ["W"] }],
    [],
    options,
    [{ name: "W", kind: "vcs", provider: "git", mode: "worktree", root: temp(), verify, verifyRetries }],
  );
  return runtime.useUnsafe("Fixer", "Fix the sum");
}

const verifies = (lines: string[]) => lines.map((line) => JSON.parse(line)).filter((entry) => entry.kind === "verify");

describe("verification in the audit", () => {
  test("adds one entry for each attempt, with the command and the exit code", async () => {
    const { lines, audit } = recording();
    const repo = repository({ "check.js": failsOnce() });

    const answer = await ask(repo, ["bun check.js"], { audit }, 1);

    expect(answer.ok).toBe(true);
    expect(verifies(lines)).toMatchObject([
      { command: "bun check.js", attempt: 1, ok: false, exitCode: 3 },
      { command: "bun check.js", attempt: 2, ok: true, exitCode: 0 },
    ]);
  });

  test("has no entry for a command skipped after a failure", async () => {
    const { lines, audit } = recording();

    await ask(repository({}), ["exit 1", "echo second"], { audit });

    expect(verifies(lines)).toMatchObject([{ command: "exit 1", attempt: 1, ok: false }]);
    expect(verifies(lines)).toHaveLength(1);
  });

  test("keeps no output without content", async () => {
    const { lines, audit } = recording(false);
    const repo = repository({ "print.js": `console.log("printed-by-verify");` });

    await ask(repo, ["bun print.js"], { audit });

    expect(verifies(lines)).toHaveLength(1);
    expect(verifies(lines)[0]).not.toHaveProperty("output");
    expect(lines.join("")).not.toContain("printed-by-verify");
  });

  test("protects the output before cutting it, with content", async () => {
    const { lines, audit } = recording(true);
    // the cut of the unprotected output would fall in the middle of the secret
    const printed = `"x".repeat(100) + "${SECRET}" + "y".repeat(${MAX_OUTPUT_TAIL - 10})`;
    const repo = repository({ "print.js": `console.log(${printed});` });

    await ask(repo, ["bun print.js"], { audit, protector: protector() });

    const [entry] = verifies(lines);
    expect(entry.output).toEndWith("y".repeat(100));
    expect(entry.output.length).toBeLessThanOrEqual(MAX_OUTPUT_TAIL + 1);
    expect(lines.join("")).not.toContain(SECRET);
    expect(lines.join("")).not.toContain(SECRET.slice(-10));
  });

  test("protects the command", async () => {
    const { lines, audit } = recording();

    await ask(repository({}), [`echo ${SECRET}`], { audit, protector: protector() });

    expect(verifies(lines)).toMatchObject([{ command: "echo <secret_1>" }]);
    expect(lines.join("")).not.toContain(SECRET);
  });

  test("fails the run when an entry cannot be written", async () => {
    const audit = createAuditLog(async (line) => {
      if (JSON.parse(line).kind === "verify") throw new Error("disk full");
    }, "r");

    const failed = await ask(repository({}), ["echo fine"], { audit }).then(
      (answer) => !answer.ok,
      () => true,
    );

    expect(failed).toBe(true);
  });

  test("protects nothing for the record without an audit log", async () => {
    const seen: string[] = [];

    await ask(repository({}), ["echo printed-by-verify"], { protector: protector(seen) });

    expect(seen.join("\n")).not.toContain("printed-by-verify");
  });
});
