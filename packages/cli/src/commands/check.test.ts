import { describe, expect, test } from "bun:test";
import { closeSync, openSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const ROOT = join(import.meta.dir, "../../../..");
const CLI = join(import.meta.dir, "../cli.ts");

interface CheckResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

async function runCheck(
  source: string,
  args: string[] = [],
  files: Record<string, string> = {},
  sourcePath = "program.sb",
): Promise<CheckResult> {
  const workDir = await mkdtemp(join(tmpdir(), "sam-check-"));
  const sourceFile = join(workDir, sourcePath);
  const stdoutFile = join(workDir, "stdout.log");
  const stderrFile = join(workDir, "stderr.log");

  await mkdir(dirname(sourceFile), { recursive: true });
  await writeFile(sourceFile, source, "utf8");
  for (const [name, contents] of Object.entries(files)) {
    const target = join(workDir, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, contents, "utf8");
  }

  let stdoutFd: number | undefined;
  let stderrFd: number | undefined;

  try {
    stdoutFd = openSync(stdoutFile, "w");
    stderrFd = openSync(stderrFile, "w");

    const proc = Bun.spawn({
      cmd: [process.execPath, CLI, "check", sourceFile, ...args],
      cwd: ROOT,
      stdout: stdoutFd,
      stderr: stderrFd,
    });

    const exitCode = await proc.exited;

    return {
      stdout: await Bun.file(stdoutFile).text(),
      stderr: await Bun.file(stderrFile).text(),
      exitCode,
    };
  } finally {
    if (stdoutFd !== undefined) closeSync(stdoutFd);
    if (stderrFd !== undefined) closeSync(stderrFd);
    await rm(workDir, { recursive: true, force: true });
  }
}

const literalSecret = [
  "provider Main {",
  '  protocol: "openai-compatible",',
  '  base_url: "https://example.test",',
  '  api_key: "sk-live-secret",',
  "  strict_schema: true",
  "}",
  "",
  "agent Reviewer {",
  "  provider: Main,",
  '  model: "gpt-test"',
  "}",
].join("\n");

const hardcodedModel = [
  "provider Main {",
  '  protocol: "openai-compatible",',
  '  base_url: "https://example.test",',
  '  api_key: env("MAIN_API_KEY"),',
  "  strict_schema: true",
  "}",
  "",
  "agent Reviewer {",
  "  provider: Main,",
  '  model: "gpt-test"',
  "}",
].join("\n");

const clean = [
  "provider Main {",
  '  protocol: "openai-compatible",',
  '  base_url: "https://example.test",',
  '  api_key: env("MAIN_API_KEY"),',
  "  strict_schema: true",
  "}",
  "",
  "agent Reviewer {",
  "  provider: Main,",
  '  model: env("MODEL")',
  "}",
].join("\n");

describe("sam check", () => {
  test("prints a versioned JSON report and exits 3 for an error", async () => {
    const result = await runCheck(literalSecret, ["--json"]);

    expect(result.exitCode).toBe(3);
    const report = JSON.parse(result.stdout);
    expect(report.version).toBe(1);
    expect(report.files).toHaveLength(1);
    expect(report.files[0].diagnostics[0].code).toBe("lint/literal-secret");
    expect(report.summary.error).toBe(1);
    expect(report.summary.warning).toBe(1);
    expect(result.stderr).toBe("");
  });

  test("warnings exit 0 unless --strict promotes them", async () => {
    const relaxed = await runCheck(hardcodedModel, ["--json"]);
    const strict = await runCheck(hardcodedModel, ["--json", "--strict"]);

    expect(relaxed.exitCode).toBe(0);
    expect(JSON.parse(relaxed.stdout).summary.warning).toBe(1);
    expect(strict.exitCode).toBe(3);
    expect(JSON.parse(strict.stdout).summary.error).toBe(1);
    expect(JSON.parse(strict.stdout).summary.warning).toBe(0);
  });

  test("prints human diagnostics to stderr", async () => {
    const result = await runCheck(literalSecret);

    expect(result.exitCode).toBe(3);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("lint/literal-secret");
    expect(result.stderr).toContain("program.sb:4:3");
  });

  test("exits 0 with no diagnostics", async () => {
    const result = await runCheck(clean);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("");
  });
});

describe("sam check parse errors", () => {
  test("wraps a parse error in the report envelope", async () => {
    const result = await runCheck("agent {", ["--json"]);

    expect(result.exitCode).toBe(3);
    const report = JSON.parse(result.stdout);
    expect(report.version).toBe(1);
    expect(report.files[0].diagnostics[0].code).toBe("syntax");
    expect(report.summary.error).toBe(1);
  });
});

describe("sam check configuration and suppressions", () => {
  test("suppresses a same-line diagnostic", async () => {
    const source = literalSecret.replace(
      '  api_key: "sk-live-secret",',
      '  api_key: "sk-live-secret", @ignore(lint/literal-secret)',
    );

    const result = await runCheck(source, ["--json"]);

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).summary.error).toBe(0);
    expect(JSON.parse(result.stdout).summary.warning).toBe(1);
  });

  test("suppresses the next line", async () => {
    const source = hardcodedModel.replace(
      '  model: "gpt-test"',
      "  @ignore(lint/hardcoded-model)\n  model: \"gpt-test\"",
    );

    const result = await runCheck(source, ["--json"]);

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).summary.warning).toBe(0);
  });

  test("reads sam.toml next to the source file", async () => {
    const result = await runCheck(literalSecret, ["--json"], {
      "sam.toml": [
        "[check.rules]",
        '"lint/literal-secret" = "off"',
        '"lint/hardcoded-model" = "off"',
        "",
      ].join("\n"),
    });

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).summary).toEqual({
      error: 0,
      warning: 0,
      info: 0,
      hint: 0,
    });
  });

  test("finds sam.toml in an ancestor directory", async () => {
    const result = await runCheck(
      literalSecret,
      ["--json"],
      {
        "sam.toml": '[check.rules]\n"lint/literal-secret" = "off"\n',
      },
      "nested/program.sb",
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout).summary.error).toBe(0);
  });

  test("ignores a legacy sam.config.json", async () => {
    const result = await runCheck(literalSecret, ["--json"], {
      "sam.config.json": JSON.stringify({
        rules: { "lint/literal-secret": "off" },
      }),
    });

    expect(result.exitCode).toBe(3);
    expect(JSON.parse(result.stdout).summary.error).toBe(1);
  });

  test("rejects an invalid configured severity", async () => {
    const result = await runCheck(literalSecret, ["--json"], {
      "sam.toml": '[check.rules]\n"lint/literal-secret" = "loud"\n',
    });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("must be one of");
  });

  test("rejects malformed TOML", async () => {
    const result = await runCheck(literalSecret, ["--json"], {
      "sam.toml": "[check.rules\noops =\n",
    });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("Invalid TOML");
  });

  test("rejects a missing explicit config", async () => {
    const result = await runCheck(literalSecret, [
      "--config",
      "/definitely/missing/sam.toml",
    ]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("Config file not found");
  });
});
