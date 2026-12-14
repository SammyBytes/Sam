import { describe, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ENV_TEMPLATE, SOURCE_TEMPLATE } from "./init/template";

const ROOT = join(import.meta.dir, "../../../..");
const CLI = join(import.meta.dir, "../cli.ts");

interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

async function runCli(
  args: string[],
  cwd: string = ROOT,
): Promise<RunResult> {
  const proc = Bun.spawn({
    cmd: [process.execPath, CLI, ...args],
    cwd,
    // Keep stdin closed so `sam run` never waits for piped flow input.
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  return { stdout, stderr, exitCode };
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

describe("sam init", () => {
  test("creates a runnable project in a new nested directory", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-init-"));
    const project = join(workDir, "nested", "demo");

    try {
      const result = await runCli(["init", project]);

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Created");
      expect(await readFile(join(project, "main.sb"), "utf8")).toBe(
        SOURCE_TEMPLATE,
      );
      expect(await readFile(join(project, ".env.example"), "utf8")).toBe(
        ENV_TEMPLATE,
      );
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("initializes the current directory when no path is given", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-init-"));

    try {
      const result = await runCli(["init"], workDir);

      expect(result.exitCode).toBe(0);
      expect(await exists(join(workDir, "main.sb"))).toBe(true);
      expect(await exists(join(workDir, ".env.example"))).toBe(true);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("the generated project runs, checks and formats", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-init-"));
    const project = join(workDir, "demo");

    try {
      expect((await runCli(["init", project])).exitCode).toBe(0);

      const run = await runCli(["run", "main.sb", "hello"], project);
      if (run.exitCode !== 0) console.error("sam run stderr:", run.stderr);
      expect(run.exitCode).toBe(0);
      expect(run.stdout.trim()).toBe("mock_message");

      const check = await runCli(["check", "--strict", "main.sb"], project);
      expect(check.exitCode).toBe(0);
      expect(check.stderr).toBe("");

      const fmt = await runCli(["fmt", "--check", "main.sb"], project);
      expect(fmt.exitCode).toBe(0);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("refuses to overwrite and writes nothing", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-init-"));
    const project = join(workDir, "demo");
    await mkdir(project);
    await writeFile(join(project, "main.sb"), "keep me\n", "utf8");

    try {
      const result = await runCli(["init", project]);

      expect(result.exitCode).toBe(2);
      expect(result.stderr).toContain("Refusing to overwrite");
      expect(await readFile(join(project, "main.sb"), "utf8")).toBe(
        "keep me\n",
      );
      expect(await exists(join(project, ".env.example"))).toBe(false);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("rejects a target that is a file", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-init-"));
    const target = join(workDir, "not-a-directory");

    try {
      await writeFile(target, "x", "utf8");
      const result = await runCli(["init", target]);

      expect(result.exitCode).toBe(2);
      expect(result.stderr).toContain("is not a directory");
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });
});
