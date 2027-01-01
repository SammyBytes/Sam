// An agent turned to HTTP must be one `sam check` accepts, and only what it must change changes.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Parser, tokenize } from "../../../../packages/compiler/src";
import { connectionOf, destinations, givenUp, LOCAL_ONLY, type Connection } from "../core/sbview/connect";
import { apply } from "../core/sbview/edit";

const CLI = join(import.meta.dir, "../../../../packages/cli/src/cli.ts");
const dir = mkdtempSync(join(tmpdir(), "connect-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const parse = (source: string) => new Parser(tokenize(source)).parse() as never;
const check = async (source: string) => {
  writeFileSync(join(dir, "f.sb"), source);
  const run = Bun.spawn(["bun", CLI, "check", "f.sb"], { cwd: dir, stdout: "pipe", stderr: "pipe" });
  return (await run.exited) === 0 ? "" : (await new Response(run.stderr).text()) + (await new Response(run.stdout).text());
};
const connect = (source: string, want: Connection, name = "A") => apply(source, parse(source), { [`agent:${name}|connection`]: JSON.stringify(want) });
const ROUTER: Connection = { block: "OpenRouter", url: { text: "https://openrouter.ai/api/v1" }, key: "ROUTER_KEY", model: "openai/gpt-5", strict: false };
const flow = `flow main(task: string) {\n  let a = use unsafe A(task)?\n  return a\n}\n`;

const LOCAL = `edition "2027"

// who writes
agent A {
  runner: claude,
  workspace: ".",
  max_turns: 4,
  max_budget_usd: 0.5,
  permissions {
    allow_web: true
  },
  token_limit: 5000
}

${flow}`;

const ONE_LINE = `edition "2027"\n\nagent A { runner: claude, workspace: ".", model: "sonnet", max_turns: 4 }\n\n${flow}`;

describe("turning an agent to HTTP", () => {
  for (const [title, source] of Object.entries({ "over several lines": LOCAL, "on one line": ONE_LINE })) {
    test(`a local agent, written ${title}`, async () => {
      const after = connect(source, ROUTER);
      expect(await check(after)).toBe("");
      expect(connectionOf(parse(after), "A")).toEqual(ROUTER);
      expect(givenUp(parse(after), "A")).toEqual([]);
    }, 60000);
  }

  test("keeps what an HTTP agent may say, and the comments", () => {
    const after = connect(LOCAL, ROUTER);
    expect(after).toContain("// who writes");
    expect(after).toContain("token_limit: 5000");
  });

  test("moves to another address and key, then to a variable and no key", async () => {
    let source = connect(LOCAL, ROUTER);
    source = connect(source, { ...ROUTER, url: { env: "AI_URL" }, key: "OTHER_KEY" });
    expect(await check(source)).toBe("");
    expect(connectionOf(parse(source), "A")).toEqual({ ...ROUTER, url: { env: "AI_URL" }, key: "OTHER_KEY" });
    source = connect(source, { ...ROUTER, url: { env: "AI_URL" }, key: null });
    expect(await check(source)).toBe("");
    expect(connectionOf(parse(source), "A")!.key).toBeNull();
    expect(connect(source, connectionOf(parse(source), "A")!)).toBe(source);
  }, 60000);

  test("takes the model from a variable, and back to a name", async () => {
    let source = connect(LOCAL, { ...ROUTER, model: { env: "MODEL" } });
    expect(await check(source)).toBe("");
    expect(connectionOf(parse(source), "A")!.model).toEqual({ env: "MODEL" });
    source = connect(source, ROUTER);
    expect(await check(source)).toBe("");
    expect(connectionOf(parse(source), "A")!.model).toBe("openai/gpt-5");
    expect(connect(source, { ...ROUTER, model: "" })).toBe(source);
    expect(connect(source, { ...ROUTER, model: { env: "" } })).toBe(source);
  }, 60000);

  test("every property a local agent has is one an HTTP agent is refused with", async () => {
    const base = connect(ONE_LINE, ROUTER);
    const value: Record<string, string> = { workspace: '"."', capabilities: "[X]", permission_mode: '"plan"', max_turns: "4", fallback_model: '"x"', allowed_tools: '"Read"', disallowed_tools: '"Read"', max_budget_usd: "1", bare: "true" };
    for (const name of LOCAL_ONLY) {
      const extra = name === "permissions" ? "permissions { allow_web: true }" : `${name}: ${value[name]}`;
      expect([name, (await check(base.replace("provider: OpenRouter,", `provider: OpenRouter,\n  ${extra},`))) === ""]).toEqual([name, false]);
    }
  }, 120000);

  test("says where each key goes", () => {
    expect(destinations(parse(connect(LOCAL, ROUTER)))).toContainEqual({ env: "ROUTER_KEY", to: "https://openrouter.ai/api/v1", credential: true });
  });
});
