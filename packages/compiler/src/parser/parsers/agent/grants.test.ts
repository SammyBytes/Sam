import { describe, expect, test } from "bun:test";
import { tokenize } from "../../../lexer";
import { generateCode } from "../../../codegen";
import { Parser } from "../..";

const source = (lines: string, runner = "claude", edition = "2027") => `edition "${edition}"
vcs W { provider: git, mode: worktree }
agent A {
  runner: ${runner},
  workspace: ".",
  ${lines}
}
flow main() { return "" }
`;
const compile = (text: string) => generateCode(new Parser(tokenize(text)).parse());
const WRITER = 'capabilities: [W],\n  permission_mode: "acceptEdits",\n  permissions { allow_writes: true, allow_paths: "src/**", allow_commands: true }';

describe("commands and web", () => {
  test.each(["claude", "opencode", "antigravity"])("reach the runtime of %s only when declared", (runner) => {
    expect(compile(source('permission_mode: "plan"', runner))).toContain("allowCommands: false, allowWeb: false");
    expect(compile(source(WRITER, runner))).toContain("allowCommands: true");
    expect(compile(source("permissions { allow_web: true }", runner))).toContain("allowWeb: true");
  });

  test("are left to the runner before edition 2027, as they were", () => {
    const old = compile(source('allowed_tools: "Bash, WebSearch"', "claude", "2026"));

    expect(old).not.toMatch(/allow(Web|Commands)/);
    expect(compile(source('permission_mode: "plan"'))).toContain("allowCommands: false, allowWeb: false");
  });

  test.each([
    ["permissions { allow_commands: true }", "allow_writes"],
    ['allowed_tools: "Bash(git *)"', "allow_commands"],
    ['allowed_tools: "Read, WebSearch"', "allow_web"],
    ['allowed_tools: "RemoteTrigger"', "never gives"],
  ])("refuses %j", (lines, reason) => {
    expect(() => compile(source(lines))).toThrow(reason);
  });
});
