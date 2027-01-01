// Every grant the panel offers must be one `sam check` accepts, and every one it holds back, one it refuses.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Parser, tokenize } from "@sam-lang/compiler";
import { COMMAND_TOOLS, locksOf, rightsOf, WEB_TOOLS, type Option, type Rights } from "../core/sbview/rights";
import { CLAUDE_COMMAND_TOOLS, CLAUDE_WEB_TOOLS } from "../../../../packages/spec/src/permissions";
import { apply } from "../core/sbview/edit";

const CLI = join(import.meta.dir, "../../../../packages/cli/src/cli.ts");
const dir = mkdtempSync(join(tmpdir(), "locks-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const parse = (source: string) => new Parser(tokenize(source)).parse() as never;
const accepted = async (source: string) => {
  writeFileSync(join(dir, "f.sb"), source);
  return (await Bun.spawn(["bun", CLI, "check", "f.sb"], { cwd: dir, stdout: "ignore", stderr: "ignore" }).exited) === 0;
};

const agent = (name: string, extra: string) => `agent ${name} {\n  runner: claude,\n  workspace: ".",\n  token_limit: 1000${extra}\n}\n`;
const writer = `,\n  permission_mode: "acceptEdits",\n  capabilities: [Copy],\n  permissions {\n    allow_writes: true,\n    allow_paths: "**",\n    allow_commands: true,\n    allow_web: true\n  }`;
const program = (...agents: string[]) => `edition "2027"\n\nvcs Copy {\n  provider: git,\n  mode: worktree\n}\n\n${agents.join("\n")}\nflow main(task: string) {\n  let a = use unsafe First(task)?\n  return a\n}\n`;

const CASES: Record<string, string> = {
  "a reader beside a copy already declared": program(agent("First", "")),
  "a tool the file names": program(agent("First", `${writer},\n  allowed_tools: "Bash(git *), WebFetch"`)),
  "readers in a chain": program(agent("First", `,\n  fallback: Second`), agent("Second", "")),
  "writers in a chain": program(agent("First", `${writer},\n  fallback: Second`), agent("Second", writer)),
  "a stand-in that may less": program(agent("First", `${writer},\n  fallback: Second`), agent("Second", `,\n  capabilities: [Copy]`)),
};
const WANT: Record<Option, (now: Rights) => Rights> = {
  read: (r) => ({ ...r, writes: "", commands: false }),
  write: (r) => ({ ...r, writes: r.writes || "**", commands: false }),
  run: (r) => ({ ...r, writes: r.writes || "**", commands: true }),
  web: (r) => ({ ...r, web: true }),
  noweb: (r) => ({ ...r, web: false }),
};

test("the tool names are the language's", () => {
  expect(COMMAND_TOOLS).toEqual([...CLAUDE_COMMAND_TOOLS]);
  expect(WEB_TOOLS).toEqual([...CLAUDE_WEB_TOOLS]);
});

for (const [title, source] of Object.entries(CASES)) {
  test(`what is held back is what sam check refuses: ${title}`, async () => {
    expect(await accepted(source)).toBe(true);
    for (const name of ["First", "Second"].filter((n) => source.includes(`agent ${n} {`))) {
      const locks = locksOf(parse(source), name);
      for (const option of Object.keys(WANT) as Option[]) {
        const after = apply(source, parse(source), { [`agent:${name}|rights`]: JSON.stringify(WANT[option](rightsOf(parse(source), name)!)) });
        // what is already so is not offered as a change
        if (after === source) continue;
        expect([name, option, await accepted(after)]).toEqual([name, option, !locks[option]]);
      }
    }
  }, 60000);
}
