import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_OUTPUT_TAIL, runCheck } from "./check";

const workDir = mkdtempSync(join(tmpdir(), "sam-check-"));

test("returns ok and the command output", async () => {
  const result = await runCheck({
    command: "echo checked",
    cwd: workDir,
    timeoutMs: 30_000,
  });

  expect(result.ok).toBe(true);
  expect(result.exit_code).toBe(0);
  expect(result.output_tail).toContain("checked");
});

test("reports a non-zero exit code without throwing", async () => {
  const result = await runCheck({
    command: "exit 3",
    cwd: workDir,
    timeoutMs: 30_000,
  });

  expect(result.ok).toBe(false);
  expect(result.exit_code).toBe(3);
});

test("runs in the declared working directory", async () => {
  writeFileSync(join(workDir, "marker.txt"), "inside\n");

  const result = await runCheck({
    command:
      process.platform === "win32" ? "type marker.txt" : "cat marker.txt",
    cwd: workDir,
    timeoutMs: 30_000,
  });

  expect(result.ok).toBe(true);
  expect(result.output_tail).toContain("inside");
});

test("reports a missing working directory as a failed check", async () => {
  const result = await runCheck({
    command: "echo never",
    cwd: join(workDir, "does-not-exist"),
    timeoutMs: 30_000,
  });

  expect(result.ok).toBe(false);
  expect(result.exit_code).toBe(-1);
  expect(result.output_tail).toContain("failed to start");
});

test("keeps only the tail of a huge output", async () => {
  writeFileSync(
    join(workDir, "big.js"),
    "process.stdout.write('x'.repeat(10000) + 'END');\n",
  );

  const result = await runCheck({
    command: "bun big.js",
    cwd: workDir,
    timeoutMs: 30_000,
  });

  expect(result.ok).toBe(true);
  expect(result.output_tail.length).toBeLessThanOrEqual(MAX_OUTPUT_TAIL + 1);
  expect(result.output_tail.endsWith("END")).toBe(true);
});

test.skipIf(process.platform === "win32")(
  "kills the command after the timeout",
  async () => {
    const result = await runCheck({
      command: "sleep 5",
      cwd: workDir,
      timeoutMs: 100,
    });

    expect(result.ok).toBe(false);
    expect(result.exit_code).toBe(-1);
    expect(result.output_tail).toContain("timed out after 100ms");
  },
  10_000,
);

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});
