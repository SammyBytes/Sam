import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CheckConfigError, analyzeSource } from "./index";

const cleanups: string[] = [];

async function sandbox(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "sam-analysis-"));
  cleanups.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    cleanups.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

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

describe("analyzeSource", () => {
  test("runs the lint analyzer and sorts diagnostics", async () => {
    const directory = await sandbox();

    const diagnostics = await analyzeSource(literalSecret, {
      startDir: directory,
    });

    expect(diagnostics.map((item) => item.code)).toEqual([
      "lint/literal-secret",
      "lint/hardcoded-model",
    ]);
  });

  test("applies sam.toml from startDir and its ancestors", async () => {
    const directory = await sandbox();
    const nested = join(directory, "src");
    await writeFile(
      join(directory, "sam.toml"),
      [
        "[check.rules]",
        '"lint/literal-secret" = "off"',
        '"lint/hardcoded-model" = "hint"',
        "",
      ].join("\n"),
      "utf8",
    );
    await mkdir(nested);

    const diagnostics = await analyzeSource(literalSecret, {
      startDir: nested,
    });

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: "lint/hardcoded-model",
      severity: "hint",
    });
  });

  test("uses an explicit config path and rejects a missing one", async () => {
    const directory = await sandbox();
    const configPath = join(directory, "ci.toml");
    await writeFile(
      configPath,
      '[check.rules]\n"lint/*" = "off"\n',
      "utf8",
    );

    expect(
      await analyzeSource(literalSecret, {
        startDir: directory,
        configPath,
      }),
    ).toEqual([]);

    await expect(
      analyzeSource(literalSecret, {
        startDir: directory,
        configPath: join(directory, "missing.toml"),
      }),
    ).rejects.toThrow(CheckConfigError);
  });

  test("uses default rules when no startDir is given", async () => {
    const diagnostics = await analyzeSource(literalSecret, {});

    expect(diagnostics.map((item) => item.code)).toEqual([
      "lint/literal-secret",
      "lint/hardcoded-model",
    ]);
  });

  test("removes diagnostics suppressed inline", async () => {
    const directory = await sandbox();
    const source = literalSecret
      .replace(
        '  api_key: "sk-live-secret",',
        '  api_key: "sk-live-secret", @ignore(lint/literal-secret)',
      )
      .replace(
        '  model: "gpt-test"',
        '  @ignore(lint/hardcoded-model)\n  model: "gpt-test"',
      );

    expect(await analyzeSource(source, { startDir: directory })).toEqual([]);
  });

  test("turns a syntax error into one diagnostic", async () => {
    const directory = await sandbox();

    const diagnostics = await analyzeSource("agent {", {
      startDir: directory,
    });

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: "syntax",
      severity: "error",
    });
  });

  test("turns a semantic error into one diagnostic and skips lint rules", async () => {
    const directory = await sandbox();

    const diagnostics = await analyzeSource(
      [
        "provider Main {",
        '  protocol: "openai-compatible",',
        '  base_url: "https://example.test",',
        '  api_key: "sk-live-secret",',
        "  strict_schema: true",
        "}",
        "",
        "agent Reviewer {",
        "  provider: Missing,",
        '  model: "gpt-test"',
        "}",
      ].join("\n"),
      { startDir: directory },
    );

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: "semantic",
      severity: "error",
    });
  });
});
