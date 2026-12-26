import { describe, expect, test } from "bun:test";
import { MAX_OUTPUT_TAIL, runCheck, type CheckSpec } from "../builtins/check";
import { createRuntime } from "../engine";
import type { RuntimeOptions } from "../engine/options";
import { createAuditLog, type AuditLog } from "./log";
import { verifyAudit } from "./verify";

const SPEC: CheckSpec = { name: "Tests", command: "echo Ana-output", cwd: ".", timeoutMs: 10_000 };
const WITHHELD = "[withheld: the data protector failed]";

const hideAna: RuntimeOptions["protector"] = async (text) => ({
  text: text.replaceAll("Ana", "<name_1>"),
  replacements: text.includes("Ana") ? { "<name_1>": "Ana" } : {},
});

const brokenProtector: RuntimeOptions["protector"] = async () => {
  throw new Error("protector down");
};

function recording(content = false, protector?: RuntimeOptions["protector"]) {
  const lines: string[] = [];
  const audit = createAuditLog(async (line) => void lines.push(line), "r", content);
  return { lines, audit, ...checking({ audit, protector }) };
}

function checking(options: RuntimeOptions) {
  const sam = createRuntime([], [], options);
  return { sam, check: sam.recordChecks(runCheck) };
}

const entries = (lines: string[]) => lines.map((line) => JSON.parse(line));
const checks = (lines: string[]) => entries(lines).filter((entry) => entry.kind === "check");

async function verified(audit: AuditLog, lines: string[]) {
  await audit.record({ kind: "end", ok: true });
  return verifyAudit(lines.join(""));
}

describe("a check in the audit", () => {
  test("adds one entry with the name and outcome, and returns the runner's result", async () => {
    const { lines, check } = recording();

    const result = await check(SPEC);

    expect(result).toEqual(await runCheck(SPEC));
    expect(entries(lines)).toHaveLength(1);
    expect(entries(lines)[0]).toMatchObject({ kind: "check", name: "Tests", ok: true, exitCode: 0 });
  });

  test("records a failing command with its exit code", async () => {
    const { lines, check } = recording();

    await check({ ...SPEC, command: "exit 3" });

    expect(checks(lines)).toMatchObject([{ ok: false, exitCode: 3 }]);
  });

  async function expectNoExitCode(change: Partial<typeof SPEC>) {
    const { lines, check } = recording();

    await check({ ...SPEC, ...change });

    expect(checks(lines)).toMatchObject([{ ok: false, exitCode: -1 }]);
  }

  // `cmd.exe` has no `exec sleep`, and killing it there leaves the child running
  test.skipIf(process.platform === "win32")("records a timeout with exit code -1", () =>
    expectNoExitCode({ command: "exec sleep 5", timeoutMs: 50 }),
  );

  test("records a spawn failure with exit code -1", () => expectNoExitCode({ cwd: "./no-such-directory-for-check" }));

  test("adds one entry per run, in loops and parallel workers, with a valid chain", async () => {
    const { lines, audit, sam, check } = recording();

    for (let i = 0; i < 2; i++) await check(SPEC);
    await sam.mapParallel([1, 2, 3], { parallel: 3 }, async () => ({ kind: "yield", value: await check(SPEC) }));

    expect(checks(lines)).toHaveLength(5);
    expect(await verified(audit, lines)).toMatchObject({ ok: true, entries: 6 });
  });
});

describe("check output in the audit", () => {
  test("is absent without content keeping", async () => {
    const { lines, check } = recording(false);

    await check(SPEC);

    expect(checks(lines)).toHaveLength(1);
    expect(lines.join("")).not.toContain("Ana-output");
  });

  test("is stored after data protection", async () => {
    const { lines, check } = recording(true, hideAna);

    const result = await check(SPEC);

    expect(result.output_tail).toBe("Ana-output");
    expect(checks(lines)).toMatchObject([{ output: "<name_1>-output" }]);
    expect(lines.join("")).not.toContain("Ana");
  });

  test("is withheld when the data protector fails", async () => {
    const { lines, check } = recording(true, brokenProtector);

    await check(SPEC);

    expect(checks(lines)).toMatchObject([{ output: WITHHELD }]);
    expect(lines.join("")).not.toContain("Ana-output");
  });

  test("keeps no piece of a protected value that the output tail cuts in two", async () => {
    const hideToken: RuntimeOptions["protector"] = async (text) => ({
      text: text.replaceAll("token-SECRET42", "<secret_1>"),
      replacements: text.includes("token-SECRET42") ? { "<secret_1>": "token-SECRET42" } : {},
    });
    const { lines, check } = recording(true, hideToken);
    const filler = MAX_OUTPUT_TAIL - "SECRET42".length;

    await check({ ...SPEC, command: `bun -e "process.stdout.write('token-SECRET42' + 'x'.repeat(${filler}))"` });

    expect(checks(lines)).toHaveLength(1);
    expect(lines.join("")).not.toContain("SECRET42");
  });
});

describe("recording and the run", () => {
  test("returns the same result without an audit log", async () => {
    const { check } = checking({});

    expect(await check(SPEC)).toEqual(await runCheck(SPEC));
  });

  test("does not continue when the audit write fails", async () => {
    const audit = createAuditLog(async () => {
      throw new Error("disk full");
    }, "r");
    const { check } = checking({ audit });

    await expect(check(SPEC)).rejects.toThrow("disk full");
    await expect(audit.record({ kind: "end", ok: true })).rejects.toThrow("disk full");
  });

  test("an audit with no check entries still verifies", async () => {
    const lines: string[] = [];
    const audit = createAuditLog(async (line) => void lines.push(line), "r");

    expect(await verified(audit, lines)).toMatchObject({ ok: true, entries: 1 });
  });
});
