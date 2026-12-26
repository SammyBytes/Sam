import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { Parser } from "./index";

const parse = (source: string) => new Parser(tokenize(source)).parse();

const SERVER = 'command: "server", tools: [read, mut write]';
const REMOTE = 'url: "https://example.com/mcp", tools: [read]';
const mcp = (lines: string, name = "Hub") => `mcp ${name} { ${lines} }`;

const agent = (name: string, lines: string) => `agent ${name} { ${lines} }\n`;
const CLAUDE = 'runner: claude, workspace: "."';
const HTTP = 'provider: Main, model: "m"';
const PROVIDER = 'provider Main { protocol: "openai-compatible", base_url: "https://example.com", api_key: env("KEY") }\n';
const HANDLES = "vcs Copy { provider: git, mode: worktree }\nforge Origin { provider: github, auth: app }\n";

const withCapabilities = (list: string, lines = CLAUDE) =>
  `${mcp(SERVER)}\n${HANDLES}${agent("A", `${lines}, capabilities: [${list}]`)}`;

/** A claude agent with an MCP tool whose fallbacks are the given agents, in order. */
function chain(...fallbacks: string[]): string {
  const agents = [`${CLAUDE}, capabilities: [Hub.read]`, ...fallbacks];
  const declared = agents.map((lines, index) => {
    const next = index < agents.length - 1 ? `, fallback: A${index + 1}` : "";
    return agent(`A${index}`, `${lines}, token_limit: 5${next}`);
  });
  // an unused provider is an error of its own
  const provider = fallbacks.includes(HTTP) ? PROVIDER : "";
  return `${mcp(SERVER)}\n${provider}${declared.join("")}`;
}

describe("mcp declarations", () => {
  test("parses a local server", () => {
    const program = parse(mcp('command: "npx", args: ["-y", "pkg@1.0.0"], env: ["API_KEY"], tools: [read]', "Local"));

    expect(program.body[0]).toMatchObject({
      type: "McpDeclaration",
      name: "Local",
      command: "npx",
      args: ["-y", "pkg@1.0.0"],
      env: ["API_KEY"],
      tools: [{ name: "read", mutates: false }],
    });
  });

  test("parses a remote server with a token and mut tools", () => {
    const program = parse(mcp('url: "https://example.com/mcp", token: env("HUB_TOKEN"), tools: [read, mut write]'));

    expect(program.body[0]).toMatchObject({
      type: "McpDeclaration",
      name: "Hub",
      url: "https://example.com/mcp",
      token: "HUB_TOKEN",
      tools: [
        { name: "read", mutates: false },
        { name: "write", mutates: true },
      ],
    });
  });

  test("`mcp` and `mut` stay usable as names", () => {
    expect(() => parse("flow main(mcp: string, mut: string) { let x = mcp  return mut }")).not.toThrow();
    expect(() => parse(`${agent("mcp", CLAUDE)}${agent("mut", CLAUDE)}`)).not.toThrow();
  });

  test("a tool may be named mut", () => {
    const program = parse(mcp('command: "server", tools: [mut, mut mut_it]'));

    expect(program.body[0]).toMatchObject({
      tools: [
        { name: "mut", mutates: false },
        { name: "mut_it", mutates: true },
      ],
    });
  });

  test.each([
    [`command: "server", ${REMOTE}`, "url"],
    ["tools: [read]", "command"],
    ['command: "server", token: env("T"), tools: [read]', "token"],
    [`${REMOTE}, args: ["x"]`, "args"],
    [`${REMOTE}, env: ["KEY"]`, "env"],
    ['command: "server"', "tools"],
    ['command: "server", tools: []', "tools"],
    ['command: "server", tools: [*]', "\\*|wildcard"],
    ['command: "server", tools: [read, read]', "read"],
    ['command: "server", tools: [read, mut read]', "read"],
    [`${SERVER}, retries: 1`, "retries"],
    [`${SERVER}, command: "other"`, "command"],
    ['command: "server", env: ["KEY=value"], tools: [read]', "env"],
    [`${REMOTE}, token: env("KEY=value")`, "token|env"],
  ])("refuses %s", (lines, reason) => {
    expect(() => parse(mcp(lines))).toThrow(new RegExp(reason));
    expect(() => parse(mcp(lines))).toThrow("Hub");
  });

  test("refuses a literal token without repeating it", () => {
    const source = mcp(`${REMOTE}, token: "sk-literal-secret"`);

    expect(() => parse(source)).toThrow("Hub");
    expect(() => parse(source)).not.toThrow("sk-literal-secret");
  });

  test.each([
    "http://example.com/mcp",
    "http://localhost.example.com/mcp",
    "https://user:password@example.com/mcp",
  ])("refuses the url %s", (url) => {
    expect(() => parse(mcp(`url: "${url}", tools: [read]`))).toThrow("Hub");
  });

  test.each(["https://example.com/mcp", "http://localhost/mcp", "http://localhost:3000/mcp"])(
    "accepts the url %s",
    (url) => {
      expect(() => parse(mcp(`url: "${url}", tools: [read]`))).not.toThrow();
    },
  );

  test.each([
    `${mcp(SERVER)}\n${mcp(REMOTE)}`,
    `${mcp(SERVER)}\n${agent("Hub", CLAUDE)}`,
  ])("refuses a clashing server name", (source) => {
    expect(() => parse(source)).toThrow("Hub");
  });
});

describe("mcp capabilities", () => {
  test("mix with vcs and forge names", () => {
    const program = parse(withCapabilities("Copy, Hub.read, Origin"));
    const declared = program.body.find((node) => node.type === "AgentDeclaration");

    expect(declared).toMatchObject({
      properties: expect.arrayContaining([
        expect.objectContaining({ value: { type: "CapabilityList", value: ["Copy", "Hub.read", "Origin"] } }),
      ]),
    });
  });

  test("keep one vcs per agent", () => {
    const source = `vcs Other { provider: git, mode: worktree }\n${withCapabilities("Copy, Other, Hub.read")}`;

    expect(() => parse(source)).toThrow("more than one 'vcs'");
  });

  test.each([
    ["Nope.read", "Nope"],
    ["Hub.delete", "delete"],
    ["Hub.write", "mut"],
    ["Hub", "Hub"],
    ["Hub.read, Hub.read", "Hub\\.read"],
  ])("refuses %s", (list, reason) => {
    expect(() => parse(withCapabilities(list))).toThrow(new RegExp(reason));
  });

  test("a bare server name is not reported as undeclared", () => {
    expect(() => parse(withCapabilities("Hub"))).toThrow(/\bA\b/);
    expect(() => parse(withCapabilities("Hub"))).not.toThrow("undeclared capability");
  });

  test.each(['runner: antigravity, workspace: "."', 'runner: opencode, workspace: "."'])("refuses %s", (lines) => {
    expect(() => parse(withCapabilities("Hub.read", lines))).toThrow(/\bA\b/);
  });

  test("refuses an HTTP provider", () => {
    expect(() => parse(`${PROVIDER}${withCapabilities("Hub.read", HTTP)}`)).toThrow(/\bA\b/);
  });

  test.each([
    ["antigravity", ['runner: antigravity, workspace: "."']],
    ["opencode", ['runner: opencode, workspace: "."']],
    ["an HTTP provider", [HTTP]],
    ["antigravity further down", [CLAUDE, 'runner: antigravity, workspace: "."']],
    ["opencode further down", [CLAUDE, 'runner: opencode, workspace: "."']],
    ["an HTTP provider further down", [CLAUDE, HTTP]],
  ])("refuses a fallback to %s", (_, fallbacks) => {
    expect(() => parse(chain(...fallbacks))).toThrow(/\bA\d\b/);
  });

  test("accepts claude, with a claude fallback", () => {
    expect(() => parse(withCapabilities("Hub.read"))).not.toThrow();
    expect(() => parse(chain(CLAUDE))).not.toThrow();
  });
});
