/** README.md covers what the CLI and the language offer. */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { generateCode } from "../packages/compiler/src/codegen";
import { tokenize } from "../packages/compiler/src/lexer";
import { Parser } from "../packages/compiler/src/parser";

const ROOT = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8").replaceAll("\r\n", "\n");
const README = read("README.md");

/** A one-line roadmap entry does not teach a feature. */
const GUIDE = README.replace(/^## Roadmap$[\s\S]*?(?=^## )/m, "");
const CLI_TABLE = README.match(/^## CLI Reference$[\s\S]*?(?=^### )/m)?.[0] ?? "";

const COMMANDS = [...read("packages/cli/src/cli.ts").matchAll(/^ {4}(\w+): \(\)/gm)].map((match) => match[1]!);

const ANALYZER = "packages/compiler/src/analyzer";
const LINT_RULES = readdirSync(join(ROOT, ANALYZER))
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
  .flatMap((file) => [...read(`${ANALYZER}/${file}`).matchAll(/code: "lint\/([a-z-]+)"/g)])
  .map((match) => match[1]!);

const FEATURES: [string, RegExp][] = [
  ["an api declaration", /^api [A-Za-z]\w*\(/m],
  ["a call to an api", /\bcall [A-Za-z]\w*\(/],
  ["sensitive fields", /`sensitive`|: *string sensitive\b/],
  ["the [data] section", /\[data\]/],
  ["the data protector", /\bprotector\b/],
  ["the approve statement", /`approve`|^\s*approve[ (]/m],
  ["[approval] required", /\[approval\][\s\S]{0,40}\brequired\b/],
  ["sam serve", /\bsam serve\b/],
  ["sam approvals", /\bsam approvals\b/],
  ["sam approve", /\bsam approve\b/],
  ["sam deny", /\bsam deny\b/],
  ["the [audit] section", /\[audit\]/],
  ["sam audit", /\bsam audit\b/],
  ["sam mcp sync", /\bsam mcp sync\b/],
  ['edition "2027"', /edition "2027"/],
  ["token_limit", /\btoken_limit\b/],
  ["fallback agents", /`fallback`|\bfallback:/],
  ["on_token_limit", /\bon_token_limit\b/],
  ["the antigravity runner in the runner table", /^\| `runner` \|.*\bantigravity\b/m],
  ["the claude runner in the runner table", /^\| `runner` \|.*\bclaude\b/m],
  ["a link to docs/serve.md", /\]\((\.\/)?docs\/serve\.md/],
  ["a link to docs/proposals/", /\]\((\.\/)?docs\/proposals\//],
  ["a link to examples/api", /\]\((\.\/)?examples\/api\b/],
];

const NEW_SYNTAX = /^edition "2027"|^api |\bsensitive\b|\btoken_limit:|\brunner: antigravity\b|^\s*approve[ (]/m;

/** Fragments that lean on declarations shown elsewhere are not whole programs. */
function isWholeProgram(source: string): boolean {
  const used = [...source.matchAll(/\buse (?:unsafe )?([A-Z]\w*)/g)];
  const declared = used.every((match) => new RegExp(`^agent ${match[1]} `, "m").test(source));
  return declared && /^(private )?flow /m.test(source);
}

function newPrograms(): string[] {
  const blocks = [...README.matchAll(/^```(?:sb|sam)\n([\s\S]*?)^```$/gm)].map((match) => match[1]!);
  return blocks.filter((source) => NEW_SYNTAX.test(source) && isWholeProgram(source));
}

function compile(source: string): void {
  generateCode(new Parser(tokenize(source)).parse(), { sourceDir: ROOT });
}

describe("README.md", () => {
  test("lists every CLI command in the CLI Reference table", () => {
    const missing = COMMANDS.filter((name) => !new RegExp(`^\\| \`sam ${name}[ \`]`, "m").test(CLI_TABLE));

    expect(COMMANDS).toContain("run");
    expect(missing).toEqual([]);
  });

  test("lists every lint rule in the rules table", () => {
    expect(LINT_RULES).toContain("rule-of-two");
    const missing = LINT_RULES.filter((rule) => !README.includes(`| \`lint/${rule}\` |`));

    expect(missing).toEqual([]);
  });

  test("documents the features of the language and the CLI", () => {
    const missing = FEATURES.filter(([, pattern]) => !pattern.test(GUIDE)).map(([name]) => name);

    expect(missing).toEqual([]);
  });

  test("shows whole programs with the new syntax that compile", () => {
    expect(newPrograms().length).toBeGreaterThan(0);
    for (const source of newPrograms()) {
      expect(() => compile(source)).not.toThrow();
    }
  });
});
