import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../../../..");
const CLI = join(import.meta.dir, "../cli.ts");

interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

async function runPlan(args: string[]): Promise<RunResult> {
  const proc = Bun.spawn({
    cmd: [process.execPath, CLI, "plan", ...args],
    cwd: ROOT,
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

async function withSource(
  source: string,
  run: (file: string) => Promise<void>,
): Promise<void> {
  const workDir = await mkdtemp(join(tmpdir(), "sam-plan-"));
  const file = join(workDir, "program.sb");
  await writeFile(file, source, "utf8");
  try {
    await run(file);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

const source = `
schema Patch {
  summary: string
}

agent Fixer {
  runner: mock,
  workspace: "."
}

check Tests {
  run: "bun test",
  cwd: ".",
  timeout: 30s
}

flow main(input: string) {
  let repair = loop with { max_rounds: 2 } {
    let run = check Tests
    if (run.ok) {
      stop "passed", run
    }
    let fix = use Fixer<Patch>(\`fix \${input}\`)
  }
  return repair
}
`;

describe("sam plan", () => {
  test("prints the static graph on stdout", async () => {
    await withSource(source, async (file) => {
      const result = await runPlan([file]);

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("static call graph for flow 'main'");
      expect(result.stdout).toContain("loop (max_rounds: 2)");
      expect(result.stdout).toContain("check Tests (bun test)");
      expect(result.stdout).toContain("agent Fixer runner=mock");
      expect(result.stdout).toContain("prompt=<dynamic>");
    });
  });

  test("prints a JSON report with counts", async () => {
    await withSource(source, async (file) => {
      const result = await runPlan(["--json", file]);

      expect(result.exitCode).toBe(0);
      const parsed = JSON.parse(result.stdout) as {
        flow: string;
        agents: number;
        checks: number;
        steps: Array<{ kind: string }>;
      };
      expect(parsed.flow).toBe("main");
      expect(parsed.agents).toBe(1);
      expect(parsed.checks).toBe(1);
      expect(parsed.steps[0]?.kind).toBe("loop");
    });
  });

  test("does not execute checks or agents", async () => {
    const source = `
check Fails {
  run: "exit 7",
  cwd: ".",
  timeout: 30s
}

flow main() {
  return check Fails
}
`;

    await withSource(source, async (file) => {
      const result = await runPlan(["--json", file]);

      expect(result.exitCode).toBe(0);
      const parsed = JSON.parse(result.stdout) as {
        checks: number;
      };
      expect(parsed.checks).toBe(1);
    });
  });

  test("selects a flow with --flow", async () => {
    const source = `
agent A {
  runner: mock,
  workspace: "."
}

flow other() {
  let a = use unsafe A("hi")
  return a
}

flow main() {
  return "main"
}
`;

    await withSource(source, async (file) => {
      const result = await runPlan(["--json", "--flow", "other", file]);

      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout).flow).toBe("other");
      expect(JSON.parse(result.stdout).agents).toBe(1);
    });
  });

  test("reports invalid source with the compile exit code", async () => {
    await withSource("agent {\n", async (file) => {
      const result = await runPlan([file]);

      expect(result.exitCode).toBe(3);
      expect(result.stderr).toContain("error [syntax]");
    });
  });

  test("reports a missing file with the usage exit code", async () => {
    const result = await runPlan(["does-not-exist.sb"]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("File not found");
  });

  test("reports a missing entry flow with the compile exit code", async () => {
    await withSource("private flow helper() { return 1 }", async (file) => {
      const result = await runPlan([file]);

      expect(result.exitCode).toBe(3);
      expect(result.stderr).toContain("No executable public flow found");
    });
  });
});
