import { describe, expect, test } from "bun:test";
import { closeSync, existsSync, openSync } from "node:fs";
import { mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ROOT = join(import.meta.dir, "../../..");
const DIST = join(ROOT, "dist");
const BINARY = join(DIST, process.platform === "win32" ? "sam.exe" : "sam");

interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/**
 * Runs a command with stdout/stderr redirected to files. Some Bun versions
 * return empty piped output from subprocesses spawned inside `bun test`.
 */
async function runCommand(
  cmd: string[],
  cwd: string,
): Promise<CommandResult> {
  const workDir = await mkdtemp(join(tmpdir(), "sam-command-"));
  const stdoutFile = join(workDir, "stdout.log");
  const stderrFile = join(workDir, "stderr.log");
  const stdoutFd = openSync(stdoutFile, "w");
  const stderrFd = openSync(stderrFile, "w");

  try {
    const proc = Bun.spawn({
      cmd,
      cwd,
      stdout: stdoutFd,
      stderr: stderrFd,
    });

    const exitCode = await proc.exited;

    closeSync(stdoutFd);
    closeSync(stderrFd);

    return {
      exitCode,
      stdout: await readFile(stdoutFile, "utf8"),
      stderr: await readFile(stderrFile, "utf8"),
    };
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/** Moves an existing dist/ aside so the test starts from a clean checkout. */
async function stashDist(): Promise<string | undefined> {
  if (!existsSync(DIST)) {
    return undefined;
  }

  const backup = join(ROOT, `.dist-test-backup-${crypto.randomUUID()}`);
  await rename(DIST, backup);
  return backup;
}

async function restoreDist(backup: string | undefined): Promise<void> {
  await rm(DIST, { recursive: true, force: true });
  if (backup !== undefined) {
    await rename(backup, DIST);
  }
}

function describeCommand(result: CommandResult): string {
  return `exit=${result.exitCode} stdout=${JSON.stringify(
    result.stdout,
  )} stderr=${JSON.stringify(result.stderr)}`;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("build:bin", () => {
  test("creates dist/ from a clean checkout and reports the package version", async () => {
    const backup = await stashDist();

    try {
      const build = await runCommand(
        [process.execPath, "run", "build:bin"],
        ROOT,
      );
      expect(build.exitCode, describeCommand(build)).toBe(0);
      expect(existsSync(BINARY)).toBe(true);

      const version = await runCommand([BINARY, "--version"], ROOT);
      expect(version.exitCode, describeCommand(version)).toBe(0);

      const packageJson = JSON.parse(
        await readFile(join(ROOT, "package.json"), "utf8"),
      ) as { version: string };
      expect(version.stdout.trim()).toBe(packageJson.version);
    } finally {
      await restoreDist(backup);
    }
  }, 180_000);
});
