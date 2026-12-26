import { describe, expect, test } from "bun:test";
import { Parser, tokenize } from "@sam-lang/compiler";
import { canWrite } from "./load";

describe("what a webhook may start without allow_writes", () => {
  test.each([
    'document Notes { provider: markdown, path: "out/notes.md" }\nflow main(t: string) { publish Notes(t, t)\n return t }',
    'vcs Tree { provider: git, mode: worktree, publish: push, share: run }\nflow main(t: string) { if (t == "go") { publish Tree(t, t) }\n return t }',
  ])("counts a publish as writing: %j", (source) => {
    expect(canWrite(new Parser(tokenize(source)).parse())).toBe(true);
  });
});
