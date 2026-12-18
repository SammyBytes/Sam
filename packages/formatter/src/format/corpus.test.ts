import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { Parser, tokenize } from "@sam-lang/compiler";
import { formatSource, isFormatted } from "../index";

const repoRoot = path.resolve(import.meta.dir, "../../../..");

function trackedSamFiles(): string[] {
  const result = Bun.spawnSync({
    cmd: ["git", "ls-files", "*.sb"],
    cwd: repoRoot,
    stdout: "pipe",
    stderr: "pipe",
  });

  if (result.exitCode !== 0) {
    throw new Error(
      `git ls-files failed: ${result.stderr.toString().trim() || result.exitCode}`,
    );
  }

  return result.stdout
    .toString()
    .split("\n")
    .filter((line) => line.length > 0);
}

function withoutSpans(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutSpans);
  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key !== "span" && !key.endsWith("Span")) {
        result[key] = withoutSpans(item);
      }
    }
    return result;
  }
  return value;
}

const corpus = trackedSamFiles();

describe("tracked Sam corpus", () => {
  test("finds the repository's Sam sources", () => {
    expect(corpus.length).toBeGreaterThan(0);
  });

  for (const file of corpus) {
    test(`formats ${file} idempotently without changing the AST`, () => {
      const source = fs.readFileSync(path.join(repoRoot, file), "utf8");
      const output = formatSource(source);

      expect(formatSource(output)).toBe(output);
      expect(isFormatted(source)).toBe(true);
      expect(withoutSpans(new Parser(tokenize(output)).parse())).toEqual(
        withoutSpans(new Parser(tokenize(source)).parse()),
      );
    });
  }
});
