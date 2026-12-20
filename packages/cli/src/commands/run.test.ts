import { describe, expect, test } from "bun:test";
import { closeSync, openSync } from "node:fs";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ROOT = join(import.meta.dir, "../../../..");
const CLI = join(import.meta.dir, "../cli.ts");

interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  ephemeralFiles: string[];
}

/** Renders the full result so assertion failures stay debuggable in CI. */
function describeRun(result: RunResult): string {
  return `exit=${result.exitCode} stdout=${JSON.stringify(
    result.stdout,
  )} stderr=${JSON.stringify(result.stderr)} ephemeral=${JSON.stringify(
    result.ephemeralFiles,
  )}`;
}

/**
 * Executes the real CLI in a subprocess with an isolated TMPDIR, so the
 * ephemeral `sam-run-*.ts` files can be asserted without touching the host
 * temporary directory.
 */
async function runSam(
  source: string,
  options: {
    stdinText?: string;
    files?: Record<string, string>;
    args?: string[];
  } = {},
): Promise<RunResult> {
  const workDir = await mkdtemp(join(tmpdir(), "sam-run-work-"));
  const runtimeTmpDir = await mkdtemp(join(tmpdir(), "sam-run-tmp-"));
  const sourceFile = join(workDir, "program.sb");
  const stdoutFile = join(workDir, "stdout.log");
  const stderrFile = join(workDir, "stderr.log");

  await writeFile(sourceFile, source, "utf8");
  for (const [name, contents] of Object.entries(options.files ?? {})) {
    await writeFile(join(workDir, name), contents, "utf8");
  }

  let stdoutFd: number | undefined;
  let stderrFd: number | undefined;

  try {
    // Redirect to files instead of pipes: some Bun versions return empty
    // piped output from subprocesses spawned inside `bun test`.
    stdoutFd = openSync(stdoutFile, "w");
    stderrFd = openSync(stderrFile, "w");

    const proc = Bun.spawn({
      cmd: [process.execPath, CLI, "run", sourceFile, ...(options.args ?? [])],
      cwd: ROOT,
      env: {
        ...process.env,
        // `os.tmpdir()` honors TMPDIR on Unix and TEMP/TMP on Windows.
        TMPDIR: runtimeTmpDir,
        TEMP: runtimeTmpDir,
        TMP: runtimeTmpDir,
      },
      stdin: options.stdinText === undefined ? "ignore" : "pipe",
      stdout: stdoutFd,
      stderr: stderrFd,
    });

    if (options.stdinText !== undefined) {
      proc.stdin.write(options.stdinText);
      proc.stdin.end();
    }

    const exitCode = await proc.exited;

    closeSync(stdoutFd);
    closeSync(stderrFd);
    stdoutFd = undefined;
    stderrFd = undefined;

    const [stdout, stderr] = await Promise.all([
      readFile(stdoutFile, "utf8"),
      readFile(stderrFile, "utf8"),
    ]);

    const ephemeralFiles = (await readdir(runtimeTmpDir)).filter((name) =>
      /^sam-run-.*\.ts$/.test(name),
    );

    return { stdout, stderr, exitCode, ephemeralFiles };
  } finally {
    if (stdoutFd !== undefined) {
      try {
        closeSync(stdoutFd);
      } catch {}
    }
    if (stderrFd !== undefined) {
      try {
        closeSync(stderrFd);
      } catch {}
    }

    await rm(workDir, { recursive: true, force: true });
    await rm(runtimeTmpDir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// `sam run` integration tests
// ---------------------------------------------------------------------------

describe("sam run", () => {
  test("executes a flow with the mock runner and prints its output", async () => {
    const source = `
schema Ping {
  message: string
}

agent MockPing {
  runner: mock,
  workspace: "."
}

flow main() {
  let result = use MockPing<Ping>("ping")
  if (!result.ok) {
    return "error"
  }
  return result.value.message
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("mock_message");
    expect(result.stderr, context).toBe("");
    expect(result.ephemeralFiles, context).toEqual([]);
  });

  test("runs a declared check and returns its output", async () => {
    const source = `
check Echo {
  run: "echo checked",
  cwd: ".",
  timeout: 30s
}

flow main() {
  let run = check Echo
  return run.output_tail
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("checked");
    expect(result.stderr, context).toBe("");
  });

  test("returns the exit code of a failing check", async () => {
    const source = `
check Fail {
  run: "exit 3",
  cwd: ".",
  timeout: 30s
}

flow main() {
  let run = check Fail
  return run.exit_code
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("3");
    expect(result.stderr, context).toBe("");
  });

  test("stops a bounded loop at max_rounds and reports the round count", async () => {
    const source = `
check Echo {
  run: "echo round",
  cwd: ".",
  timeout: 30s
}

flow main() {
  let repair = loop with { max_rounds: 3 } {
    let run = check Echo
  }

  return repair.rounds
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("3");
    expect(result.stderr, context).toBe("");
  });

  test("returns the stop reason and value from a bounded loop", async () => {
    const source = `
flow main() {
  let repair = loop with { max_rounds: 5 } {
    stop "passed", "finished"
  }

  return repair.value
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("finished");
    expect(result.stderr, context).toBe("");
  });

  test("accepts a caller-defined stop reason such as budget", async () => {
    const source = `
flow main() {
  let repair = loop with { max_rounds: 3 } {
    stop "budget"
  }

  return repair.stop_reason
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("budget");
    expect(result.stderr, context).toBe("");
  });

  test("propagates a return out of a bounded loop", async () => {
    const source = `
flow main() {
  let repair = loop with { max_rounds: 2 } {
    return "early"
  }

  return "late"
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("early");
    expect(result.stderr, context).toBe("");
  });

  test("reads a file relative to the .sb workspace", async () => {
    const source = `
flow main() {
  return file("spec.md")
}
`;

    const result = await runSam(source, {
      files: { "spec.md": "contract body\n" },
    });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("contract body");
    expect(result.stderr, context).toBe("");
  });

  test("rejects a file that escapes the workspace", async () => {
    const source = `
flow main() {
  return file("..")
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(10);
    expect(result.stderr, context).toContain("inside the workspace");
  });

  test("round-trips a typed list field from a schema", async () => {
    const source = `
schema BatchResult {
  verdicts: boolean[],
  notes: string[]
}

agent MockBatch {
  runner: mock,
  workspace: "."
}

flow main() {
  let result = use MockBatch<BatchResult>("batch")
  if (!result.ok) {
    return "error"
  }
  return result.value.verdicts
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(JSON.parse(result.stdout), context).toEqual([]);
    expect(result.stderr, context).toBe("");
  });

  test("returns exitCode 4 when a flow resolves to an agent failure", async () => {
    const source = `
agent BrokenReviewer {
  runner: mock,
  workspace: "./package.json"
}

flow main() {
  let result = use unsafe BrokenReviewer("ping")
  return result
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(4);
    expect(result.stdout, context).toBe("");
    expect(JSON.parse(result.stderr), context).toMatchObject({
      code: "EXECUTION_ERROR",
      agentName: "BrokenReviewer",
    });
    expect(result.ephemeralFiles, context).toEqual([]);
  });

  test("returns exitCode 2 for invalid flow arguments", async () => {
    const source = `
flow main(count: number) {
  return count
}
`;

    const result = await runSam(source, { args: ["not-a-number"] });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(2);
    expect(result.stderr, context).toContain("Invalid number");
  });

  test("returns exitCode 3 for a syntax error", async () => {
    const result = await runSam("flow main( {");
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(3);
    expect(result.stderr, context).not.toBe("");
  });

  test("treats a check result as data, not as a failed Result", async () => {
    const source = `
check Fail {
  run: "exit 3",
  cwd: ".",
  timeout: 30s
}

flow main() {
  return check Fail
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(JSON.parse(result.stdout), context).toMatchObject({
      ok: false,
      exit_code: 3,
    });
  });

  test("removes ephemeral sam-run files after a successful execution", async () => {
    const source = `
flow main() {
  return "done"
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("done");
    expect(result.ephemeralFiles, context).toEqual([]);
  });

  test("removes ephemeral sam-run files when the flow throws", async () => {
    const source = `
flow main() {
  return undefinedValue
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).not.toBe(0);
    expect(result.ephemeralFiles, context).toEqual([]);
  });

  test("chains one agent's response into another through a template literal", async () => {
    const source = `
schema Draft {
  body: string
}

agent Writer {
  runner: mock,
  workspace: "."
}

agent Reviewer {
  runner: mock,
  workspace: "."
}

flow main(input: string) {
  let draft = use Writer<Draft>(input)
  if (!draft.ok) {
    return draft
  }

  let review = use unsafe Reviewer(\`Review this: \${draft.value.body}\`)
  if (!review.ok) {
    return review
  }

  return review.value
}
`;

    const result = await runSam(source, { stdinText: "original input" });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe(
      "Mock output for: Review this: mock_body",
    );
    expect(result.stderr, context).toBe("");
    expect(result.ephemeralFiles, context).toEqual([]);
  });

  test("runs a flow that iterates over chunk() with a for loop", async () => {
    const source = `
flow main() {
  for part in chunk("aaaa bbbb", 5) {
    return part
  }
  return "none"
}
`;

    const result = await runSam(source);
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("aaaa");
    expect(result.stderr, context).toBe("");
    expect(result.ephemeralFiles, context).toEqual([]);
  });

  test("reads a single string argument from stdin when no flow args are given", async () => {
    const source = `
flow main(input: string) {
  return input
}
`;

    const result = await runSam(source, { stdinText: "piped input\n" });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("piped input");
    expect(result.ephemeralFiles, context).toEqual([]);
  });

  test("prints usage to stderr with --report", async () => {
    const source = `
schema Ping {
  message: string
}

agent MockPing {
  runner: mock,
  workspace: "."
}

flow main() {
  let result = use MockPing<Ping>("ping")
  if (!result.ok) {
    return result
  }
  return result.value.message
}
`;

    const result = await runSam(source, { args: ["--report"] });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("mock_message");
    expect(result.stderr, context).toContain("usage:");
    expect(result.stderr, context).toContain("MockPing");
  });

  test("prints the result and usage as one JSON object with --json", async () => {
    const source = `
schema Ping {
  message: string
}

agent MockPing {
  runner: mock,
  workspace: "."
}

flow main() {
  let result = use MockPing<Ping>("ping")
  if (!result.ok) {
    return result
  }
  return result.value.message
}
`;

    const result = await runSam(source, { args: ["--json"] });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stderr, context).toBe("");
    const parsed = JSON.parse(result.stdout) as {
      result: unknown;
      usage: { agents: Array<{ agent: string }> };
    };
    expect(parsed.result).toBe("mock_message");
    expect(parsed.usage.agents[0]?.agent).toBe("MockPing");
  });

  test("--dry-run records a check without running it", async () => {
    const source = `
check Fail {
  run: "exit 7",
  cwd: ".",
  timeout: 30s
}

flow main() {
  return check Fail
}
`;

    const result = await runSam(source, { args: ["--dry-run"] });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stderr, context).toContain("dry-run:");
    expect(result.stderr, context).toContain('check Fail "exit 7"');
    expect(JSON.parse(result.stdout), context).toMatchObject({
      ok: true,
      exit_code: 0,
    });
  });

  test("--dry-run --json includes requests, estimate and stop reason", async () => {
    const source = `
schema Ping {
  message: string
}

agent MockPing {
  runner: mock,
  workspace: "."
}

flow main() {
  let repair = loop with { max_rounds: 2 } {
    let result = use MockPing<Ping>("ping")
    stop "passed", result
  }
  return repair
}
`;

    const result = await runSam(source, {
      args: ["--dry-run", "--json"],
    });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      result: { stop_reason: string };
      stop_reason: string;
      usage: { totals: { source: string } };
      dry_run: {
        requests: Array<Record<string, unknown>>;
      };
    };
    expect(parsed.result.stop_reason, context).toBe("passed");
    expect(parsed.stop_reason, context).toBe("passed");
    expect(parsed.usage.totals.source, context).toBe("estimated");
    expect(parsed.dry_run.requests[0], context).toMatchObject({
      kind: "agent",
      agent: "MockPing",
      prompt: "ping",
      schema: true,
      runner: "mock",
    });
  });

  test("--dry-run does not call a provider", async () => {
    const source = `
schema Ping {
  message: string
}

provider Remote {
  protocol: "openai-compatible",
  base_url: "http://127.0.0.1:9",
  api_key: "test"
}

agent Reviewer {
  provider: Remote,
  model: "test-model",
  system_prompt: "Review"
}

flow main() {
  let result = use Reviewer<Ping>("ping")
  if (!result.ok) {
    return "error"
  }
  return result.value.message
}
`;

    const result = await runSam(source, {
      args: ["--dry-run", "--json"],
    });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      result: string;
      dry_run: { requests: Array<Record<string, unknown>> };
    };
    expect(parsed.result, context).toBe("mock_message");
    expect(parsed.dry_run.requests[0], context).toMatchObject({
      kind: "agent",
      agent: "Reviewer",
      provider: "Remote",
      model: "test-model",
      prompt: "ping",
    });
  });

  test("--dry-run-check=fail follows the failure branch into the agent", async () => {
    const source = `
schema Patch {
  summary: string
}

agent Fixer {
  runner: mock,
  workspace: "."
}

check Tests {
  run: "exit 1",
  cwd: ".",
  timeout: 30s
}

flow main() {
  let repair = loop with { max_rounds: 2 } {
    let run = check Tests
    if (run.ok) {
      stop "passed", run
    }
    let fix = use Fixer<Patch>("fix")
    if (!fix.ok) {
      stop "budget"
    }
  }
  return repair
}
`;

    const result = await runSam(source, {
      args: ["--dry-run", "--dry-run-check=fail", "--json"],
    });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      result: { stop_reason: string };
      dry_run: { requests: Array<Record<string, unknown>> };
    };
    expect(parsed.result.stop_reason, context).toBe("max_rounds");
    expect(
      parsed.dry_run.requests.map((request) => request.kind),
      context,
    ).toEqual(["check", "agent", "check", "agent"]);
    expect(parsed.dry_run.requests[0], context).toMatchObject({
      kind: "check",
      name: "Tests",
      outcome: "fail",
    });
    expect(parsed.dry_run.requests[1], context).toMatchObject({
      kind: "agent",
      agent: "Fixer",
      outcome: "pass",
    });
  });

  test("--dry-run-check selects checks by name", async () => {
    const source = `
check Smoke {
  run: "exit 1",
  cwd: ".",
  timeout: 30s
}

check Tests {
  run: "exit 1",
  cwd: ".",
  timeout: 30s
}

flow main() {
  let smoke = check Smoke
  if (!smoke.ok) {
    return "smoke-failed"
  }
  let tests = check Tests
  if (!tests.ok) {
    return "tests-failed"
  }
  return "all-passed"
}
`;

    const failedSmoke = await runSam(source, {
      args: ["--dry-run", "--dry-run-check=Smoke:fail", "--json"],
    });
    const failedTests = await runSam(source, {
      args: ["--dry-run", "--dry-run-check=Tests:fail", "--json"],
    });

    expect(failedSmoke.exitCode, describeRun(failedSmoke)).toBe(0);
    expect(JSON.parse(failedSmoke.stdout).result).toBe("smoke-failed");
    expect(JSON.parse(failedSmoke.stdout).dry_run.requests).toHaveLength(1);

    expect(failedTests.exitCode, describeRun(failedTests)).toBe(0);
    expect(JSON.parse(failedTests.stdout).result).toBe("tests-failed");
    expect(
      JSON.parse(failedTests.stdout).dry_run.requests.map(
        (request: { name?: string }) => request.name,
      ),
    ).toEqual(["Smoke", "Tests"]);
  });

  test("--dry-run-agent=fail follows the failed-agent branch", async () => {
    const source = `
schema Patch {
  summary: string
}

agent Fixer {
  runner: mock,
  workspace: "."
}

check Tests {
  run: "exit 1",
  cwd: ".",
  timeout: 30s
}

flow main() {
  let repair = loop with { max_rounds: 3 } {
    let run = check Tests
    if (run.ok) {
      stop "passed", run
    }
    let fix = use Fixer<Patch>("fix")
    if (!fix.ok) {
      stop "budget"
    }
  }
  return repair
}
`;

    const result = await runSam(source, {
      args: [
        "--dry-run",
        "--dry-run-check=fail",
        "--dry-run-agent=Fixer:fail",
        "--json",
      ],
    });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    const parsed = JSON.parse(result.stdout) as {
      result: { stop_reason: string; rounds: number };
      dry_run: { requests: Array<Record<string, unknown>> };
    };
    expect(parsed.result.stop_reason, context).toBe("budget");
    expect(parsed.dry_run.requests[1], context).toMatchObject({
      kind: "agent",
      agent: "Fixer",
      outcome: "fail",
    });
  });

  test("--dry-run selections require --dry-run", async () => {
    const result = await runSam("flow main() { return 1 }", {
      args: ["--dry-run-check=fail"],
    });

    expect(result.exitCode, describeRun(result)).toBe(2);
    expect(result.stderr).toContain("require --dry-run");
  });

  test("--dry-run selections reject unknown names", async () => {
    const result = await runSam("flow main() { return 1 }", {
      args: ["--dry-run", "--dry-run-check=Nope:fail"],
    });

    expect(result.exitCode, describeRun(result)).toBe(2);
    expect(result.stderr).toContain("unknown check 'Nope'");
  });

  test("--dry-run selection flags are not passed as flow arguments", async () => {
    const source = `
flow main(input: string) {
  return input
}
`;

    const result = await runSam(source, {
      args: ["--dry-run", "--dry-run-check=fail", "hello"],
    });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("hello");
  });

  test("--dry-run is not passed as a flow argument", async () => {
    const source = `
flow main(input: string) {
  return input
}
`;

    const result = await runSam(source, {
      args: ["--dry-run", "hello"],
    });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("hello");
    expect(result.stderr, context).toContain("dry-run:");
    expect(result.stderr, context).toContain("no agent or check calls");
  });

  test("--json includes a top-level error for a failed result", async () => {
    const source = `
agent Broken {
  runner: mock,
  workspace: "./package.json"
}

flow main() {
  let result = use unsafe Broken("ping")
  return result
}
`;

    const result = await runSam(source, { args: ["--json"] });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(4);
    const parsed = JSON.parse(result.stdout) as {
      error: { code: string; agentName: string };
    };
    expect(parsed.error, context).toMatchObject({
      code: "EXECUTION_ERROR",
      agentName: "Broken",
    });
  });

  test("keeps usage out of the flow arguments", async () => {
    const source = `
flow main(input: string) {
  return input
}
`;

    const result = await runSam(source, {
      args: ["--report", "--", "hello"],
    });
    const context = describeRun(result);

    expect(result.exitCode, context).toBe(0);
    expect(result.stdout.trim(), context).toBe("hello");
    expect(result.stderr, context).toContain("usage:");
  });
});

describe("sam run --events", () => {
  const source = `
schema Verdict { ok: boolean }
agent A { runner: mock, model: "m", workspace: ".", timeout: 5 }
flow main(x: string) {
  let v = use A<Verdict>(x)
  if (v.ok) {
    return v
  }
  return v
}
`;

  function parseEvents(stdout: string): Array<Record<string, unknown>> {
    return stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  }

  test("streams NDJSON and ends with run:end", async () => {
    const result = await runSam(source, {
      args: ["--events", "--dry-run", "--", "hello"],
    });
    const context = describeRun(result);
    const events = parseEvents(result.stdout);

    expect(result.exitCode, context).toBe(0);
    expect(events[0], context).toMatchObject({
      type: "run:start",
      schema: 1,
      flow: "main",
      dry_run: true,
    });
    expect(events.map((e) => e.type), context).toEqual([
      "run:start",
      "step:start",
      "step:end",
      "mark",
      "run:end",
    ]);
    expect(events.at(-1), context).toMatchObject({ ok: true, exit_code: 0 });
    expect(events.map((e) => e.seq), context).toEqual([0, 1, 2, 3, 4]);
    expect(result.stdout, context).not.toContain("hello");
  });

  test("a failed result sets the exit code and reports it in run:end", async () => {
    const result = await runSam(source, {
      args: ["--events", "--dry-run", "--dry-run-agent", "fail", "--", "x"],
    });
    const context = describeRun(result);
    const end = parseEvents(result.stdout).at(-1);

    expect(result.exitCode, context).toBe(4);
    expect(end, context).toMatchObject({
      type: "run:end",
      ok: false,
      exit_code: 4,
      error: { code: "EXECUTION_ERROR" },
    });
  });

  test("rejects --events together with --json", async () => {
    const result = await runSam(source, {
      args: ["--events", "--json", "--", "x"],
    });
    expect(result.exitCode, describeRun(result)).toBe(2);
    expect(result.stdout).toBe("");
  });

  test("without --events the output is unchanged", async () => {
    const result = await runSam(source, { args: ["--dry-run", "--", "x"] });
    expect(result.stdout).not.toContain('"type":"run:start"');
  });

  test("--events-verbose implies events and adds content", async () => {
    const result = await runSam(source, {
      args: ["--events-verbose", "--dry-run", "--", "verbose-word"],
    });
    const context = describeRun(result);
    const events = parseEvents(result.stdout);

    expect(result.exitCode, context).toBe(0);
    expect(events[1], context).toMatchObject({
      type: "step:start",
      prompt: "verbose-word",
    });
    expect(events.at(-1), context).toHaveProperty("result");
  });

  test("default events never carry a result field", async () => {
    const result = await runSam(source, {
      args: ["--events", "--dry-run", "--", "x"],
    });
    expect(parseEvents(result.stdout).at(-1)).not.toHaveProperty("result");
  });
});
