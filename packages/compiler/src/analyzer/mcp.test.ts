import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { Parser } from "../parser";
import { analyze } from "./index";

function unpinned(command: string, args: string[] = []) {
  const list = args.map((arg) => JSON.stringify(arg)).join(", ");
  const source = `mcp Hub { command: "${command}", args: [${list}], tools: [read] }`;
  const program = new Parser(tokenize(source)).parse();
  return analyze(program).filter((diagnostic) => diagnostic.code === "lint/unpinned-package");
}

describe("unpinned MCP packages", () => {
  test.each<[string, string[]]>([
    ["npx", ["-y", "pkg"]],
    ["npx", ["@scope/pkg"]],
    ["npx", ["pkg@latest"]],
    ["npx", ["pkg@^1.2.3"]],
    ["npx", ["--package", "pkg", "bin"]],
    ["npx -y pkg", []],
    ["bunx", ["pkg"]],
    ["uvx", ["pkg"]],
    ["uvx", ["--from", "pkg", "bin"]],
    ["uvx", ["pkg>=1.0"]],
  ])("warns for %s %j", (command, args) => {
    expect(unpinned(command, args)).toMatchObject([{ severity: "warning" }]);
    expect(unpinned(command, args)[0]?.message).toContain("Hub");
  });

  test.each<[string, string[]]>([
    ["npx", ["-y", "pkg@1.2.3"]],
    ["npx", ["@scope/pkg@1.2.3", "--verbose"]],
    ["npx", ["-p", "pkg@1.2.3", "bin"]],
    ["npx -y pkg@1.2.3", []],
    ["bunx", ["pkg@1.2.3"]],
    ["uvx", ["pkg==1.2.3"]],
    ["uvx", ["--from", "pkg==1.2.3", "bin"]],
    ["server", ["pkg"]],
  ])("accepts %s %j", (command, args) => {
    expect(unpinned(command, args)).toEqual([]);
  });
});
