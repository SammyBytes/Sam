import { describe, expect, test } from "bun:test";

import { generateCode } from "../codegen";
import { tokenize } from "../lexer";
import { Parser, validateProgram } from "./index";

const program = (vcs: string) => `vcs Main { provider: git, ${vcs} }
agent Writer { runner: mock, workspace: ".", capabilities: [Main] }
flow Go(task: string) { let done = use unsafe Writer(task) return done }`;

function compile(vcs: string): string {
  const ast = new Parser(tokenize(program(vcs))).parse();
  validateProgram(ast);
  return generateCode(ast);
}

describe("vcs share", () => {
  test("reaches the runtime", () => {
    expect(compile("mode: worktree, share: run")).toContain('share: "run"');
  });

  test.each([
    ["share: run", "requires 'mode: worktree'"],
    ["mode: worktree, share: always", "Invalid 'share' value"],
    ["mode: worktree, share: run, keep: never", "cannot be used with 'share: run'"],
    ["mode: worktree, share: run, publish: commit", "cannot be used with 'share: run'"],
  ])("refuses %s", (vcs, why) => {
    expect(() => compile(vcs)).toThrow(why);
  });
});

describe("vcs provider directory", () => {
  const directory = (vcs: string) => {
    const ast = new Parser(tokenize(program(vcs).replace("provider: git", "provider: directory"))).parse();
    validateProgram(ast);
    return generateCode(ast);
  };

  test("reaches the runtime", () => {
    expect(directory("mode: worktree, share: run")).toContain('provider: "directory"');
  });

  test.each([
    ["mode: worktree", "requires 'share: run'"],
    ['mode: worktree, share: run, base: "main"', "'base' in vcs"],
    ['mode: worktree, share: run, root: ".."', "'root' in vcs"],
  ])("refuses %s", (vcs, why) => {
    expect(() => directory(vcs)).toThrow(why);
  });
});
