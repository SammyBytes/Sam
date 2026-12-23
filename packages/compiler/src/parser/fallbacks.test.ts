import { expect, test } from "bun:test";

import { generateCode } from "../codegen";
import { tokenize } from "../lexer";
import { Parser, validateProgram } from "./index";

const compile = (source: string) => {
  const ast = new Parser(tokenize(source)).parse();
  validateProgram(ast);
  return ast;
};
const two = (a: string, b: string) => `agent A { ${a} }\nagent B { ${b} }\nflow F(t: string) { let r = use unsafe A(t) return r }`;
const claude = 'runner: claude, workspace: "."';
const antigravity = 'runner: antigravity, workspace: "."';

test("a fallback with its own limit and no more freedom compiles", () => {
  const code = generateCode(compile(two(`${claude}, token_limit: 100, fallback: B`, `${antigravity}, token_limit: 50, on_token_limit: "warn"`)));
  expect(code).toContain('tokenLimit: 100, fallback: "B"');
  expect(code).toContain('onTokenLimit: "warn"');
});

test.each([
  [`${claude}, fallback: B`, `${claude}, token_limit: 5`, "needs a 'token_limit'"],
  [`${claude}, token_limit: 5, fallback: B`, claude, "needs its own 'token_limit'"],
  [`${claude}, token_limit: 5, fallback: C`, claude, "not a declared agent"],
  [`${claude}, token_limit: 5, fallback: B`, `${claude}, token_limit: 5, fallback: A`, "go in a circle"],
  [`${claude}, token_limit: 5, fallback: B, on_token_limit: "warn"`, `${claude}, token_limit: 5`, "never take over"],
  [`${claude}, token_limit: 5, fallback: B`, 'runner: opencode, workspace: ".", token_limit: 5', "cannot hold 'opencode'"],
  [`${claude}, token_limit: 5, fallback: B`, 'runner: claude, workspace: "..", token_limit: 5', "another workspace"],
  [`${claude}, token_limit: 5, fallback: B`, `${claude}, token_limit: 5, allowed_tools: "Bash"`, "more tools"],
  [`${claude}, token_limit: 5, disallowed_tools: "Bash", fallback: B`, `${claude}, token_limit: 5`, "does not forbid"],
  [`${claude}, token_limit: 5, on_token_limit: "continue"`, claude, 'must be "stop" or "warn"'],
])("refuses %s | %s", (a, b, why) => {
  expect(() => compile(two(a, b))).toThrow(why);
});

test("a fallback cannot write when the agent it replaces cannot", () => {
  const source = `vcs Copy { provider: git, mode: worktree }
agent A { ${claude}, capabilities: [Copy], token_limit: 5, fallback: B }
agent B { ${claude}, capabilities: [Copy], token_limit: 5, permission_mode: "acceptEdits", permissions { allow_writes: true, allow_paths: "src/**" } }
flow F(t: string) { let r = use unsafe A(t) return r }`;
  expect(() => compile(source)).toThrow("may change files");
});
