/** README.md sentences and tables that predate a feature, checked against the code. */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8").replaceAll("\r\n", "\n");
const README = read("README.md");

/** The text from a heading to the next heading of the same or a higher level. */
function section(title: string): string {
  const lines = README.split("\n");
  const start = lines.findIndex((line) => line.replace(/^#+ /, "").startsWith(title));
  if (start < 0) return "";
  const level = lines[start]!.indexOf(" ");
  const ends = new RegExp(`^#{1,${level}} `);
  const length = lines.slice(start + 1).findIndex((line) => ends.test(line));
  return lines.slice(start, length < 0 ? undefined : start + 1 + length).join("\n");
}

/** The flags `sam run` declares, as they are typed. */
function runFlags(): string[] {
  const source = read("packages/cli/src/commands/run.ts");
  const names = [...source.matchAll(/^ {4}(\w+): \{/gm)].map((match) => match[1]!);
  return names
    .filter((name) => name !== "file")
    .map((name) => (name === "stdin" ? "no-stdin" : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)));
}

describe("README.md is not stale", () => {
  test("documents every flag of sam run", () => {
    const text = section("`sam run <file>");
    const missing = runFlags().filter((flag) => !new RegExp(`--${flag}(?![\\w-])`).test(text));

    expect(runFlags()).toContain("dry-run-api");
    expect(missing).toEqual([]);
  });

  test("names the CLI each local runner needs in the prerequisites", () => {
    const text = section("Prerequisites");

    expect(text).toMatch(/`opencode`/);
    expect(text).toMatch(/`claude`/);
    expect(text).toMatch(/`agy`|Antigravity/);
  });

  test("says that api and mcp declarations read env()", () => {
    const text = section("Environment variables");

    expect(text).toMatch(/`api`/);
    expect(text).toMatch(/`mcp`|\bMCP\b/);
  });

  test("says that '?' also follows an MCP tool call", () => {
    expect(section("Stopping on failure")).toMatch(/\bMCP\b|\btool\b/i);
  });

  test("says that a token limit exits with the budget code", () => {
    expect(section("Exit codes")).toMatch(/^\| `9` \|.*token/im);
  });
});
