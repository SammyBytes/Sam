import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

interface Capture {
  name?: string;
  patterns?: Rule[];
}

interface Rule {
  name?: string;
  match?: string;
  begin?: string;
  end?: string;
  include?: string;
  patterns?: Rule[];
  captures?: Record<string, Capture>;
  beginCaptures?: Record<string, Capture>;
  endCaptures?: Record<string, Capture>;
}

interface Grammar {
  name: string;
  scopeName: string;
  fileTypes: string[];
  patterns: Rule[];
  repository: Record<string, Rule>;
}

const ROOT = resolve(import.meta.dir, "../../..");
const grammar = JSON.parse(
  readFileSync(join(import.meta.dir, "sam.tmLanguage.json"), "utf8"),
) as Grammar;

function rule(name: string): Rule {
  const found = grammar.repository[name];
  if (!found) throw new Error(`Missing repository rule '${name}'`);
  return found;
}

function match(name: string, input: string): RegExpExecArray {
  const source = rule(name).match;
  if (!source) throw new Error(`Rule '${name}' has no match pattern`);
  const found = new RegExp(source).exec(input);
  if (!found) throw new Error(`Rule '${name}' did not match '${input}'`);
  return found;
}

function captureName(name: string, index: number): string | undefined {
  return rule(name).captures?.[String(index)]?.name;
}

function walkRules(value: unknown, visit: (rule: Rule) => void): void {
  if (Array.isArray(value)) {
    for (const entry of value) walkRules(entry, visit);
    return;
  }
  if (typeof value !== "object" || value === null) return;
  const candidate = value as Rule;
  if (
    typeof candidate.match === "string" ||
    typeof candidate.begin === "string" ||
    typeof candidate.include === "string" ||
    Array.isArray(candidate.patterns) ||
    candidate.captures !== undefined ||
    candidate.beginCaptures !== undefined ||
    candidate.endCaptures !== undefined
  ) {
    visit(candidate);
  }
  for (const nested of Object.values(candidate)) {
    walkRules(nested, visit);
  }
}

describe("sam TextMate grammar metadata", () => {
  test("describes the Sam language and .sb files", () => {
    expect(grammar.name).toBe("Sam");
    expect(grammar.scopeName).toBe("source.sam");
    expect(grammar.fileTypes).toEqual(["sb"]);
  });

  test("every include resolves and every regex compiles", () => {
    const includes: string[] = [];
    const patterns: string[] = [];

    walkRules(grammar, (entry) => {
      if (entry.include?.startsWith("#")) includes.push(entry.include.slice(1));
      if (entry.match) patterns.push(entry.match);
      if (entry.begin) patterns.push(entry.begin);
      if (entry.end) patterns.push(entry.end);
    });

    expect(includes.length).toBeGreaterThan(0);
    for (const include of includes) {
      expect(grammar.repository[include]).toBeDefined();
    }
    expect(patterns.length).toBeGreaterThan(0);
    for (const pattern of patterns) {
      expect(() => new RegExp(pattern)).not.toThrow();
    }
  });
});

describe("sam TextMate declarations", () => {
  test("recognizes each top-level declaration and its name", () => {
    const cases: Array<{
      rule: string;
      line: string;
      keywordGroup: number;
      keywordScope: string;
      nameGroup: number;
      nameScope: string;
    }> = [
      {
        rule: "declaration-schema",
        line: "schema Reply {",
        keywordGroup: 2,
        keywordScope: "keyword.declaration.schema.sam",
        nameGroup: 3,
        nameScope: "entity.name.type.schema.sam",
      },
      {
        rule: "declaration-agent",
        line: "  agent Assistant {",
        keywordGroup: 2,
        keywordScope: "keyword.declaration.agent.sam",
        nameGroup: 3,
        nameScope: "entity.name.type.agent.sam",
      },
      {
        rule: "declaration-provider",
        line: "provider Main {",
        keywordGroup: 2,
        keywordScope: "keyword.declaration.provider.sam",
        nameGroup: 3,
        nameScope: "entity.name.type.provider.sam",
      },
      {
        rule: "declaration-flow",
        line: "flow main(prompt: string) {",
        keywordGroup: 2,
        keywordScope: "keyword.declaration.flow.sam",
        nameGroup: 3,
        nameScope: "entity.name.function.flow.sam",
      },
      {
        rule: "declaration-private-flow",
        line: "private flow helper(x: string) {",
        keywordGroup: 3,
        keywordScope: "keyword.declaration.flow.sam",
        nameGroup: 4,
        nameScope: "entity.name.function.flow.sam",
      },
      {
        rule: "declaration-check",
        line: "check Tests {",
        keywordGroup: 2,
        keywordScope: "keyword.declaration.check.sam",
        nameGroup: 3,
        nameScope: "entity.name.function.check.sam",
      },
      {
        rule: "declaration-capability",
        line: "vcs Worktree {",
        keywordGroup: 2,
        keywordScope: "keyword.declaration.capability.sam",
        nameGroup: 3,
        nameScope: "entity.name.type.capability.sam",
      },
      {
        rule: "declaration-capability",
        line: "forge Origin {",
        keywordGroup: 2,
        keywordScope: "keyword.declaration.capability.sam",
        nameGroup: 3,
        nameScope: "entity.name.type.capability.sam",
      },
    ];

    for (const item of cases) {
      const found = match(item.rule, item.line);
      expect(found[item.keywordGroup]).toBe(item.line.trim().split(/\s+/)[0] === "private" ? "flow" : item.line.trim().split(/\s+/)[0]);
      expect(captureName(item.rule, item.keywordGroup)).toBe(item.keywordScope);
      expect(found[item.nameGroup]).toBeDefined();
      expect(captureName(item.rule, item.nameGroup)).toBe(item.nameScope);
    }
  });

  test("private flow modifiers, editions and capability kinds", () => {
    const privateFlow = match(
      "declaration-private-flow",
      "private flow helper(x: string) {",
    );
    expect(privateFlow[2]).toBe("private");
    expect(captureName("declaration-private-flow", 2)).toBe(
      "keyword.modifier.sam",
    );
    expect(privateFlow[4]).toBe("helper");

    const edition = match("declaration-edition", 'edition "2026"');
    expect(edition[2]).toBe("edition");
    expect(captureName("declaration-edition", 2)).toBe(
      "keyword.declaration.edition.sam",
    );

    for (const kind of ["vcs", "forge", "sandbox"]) {
      const found = match("declaration-capability", `${kind} Name {`);
      expect(found[2]).toBe(kind);
    }
  });

  test("does not treat properties or expressions as declarations", () => {
    expect(
      new RegExp(rule("declaration-provider").match ?? "").test(
        "  provider: Main,",
      ),
    ).toBe(false);
    expect(
      new RegExp(rule("declaration-check").match ?? "").test("  let run = check Tests"),
    ).toBe(false);
    expect(
      new RegExp(rule("declaration-schema").match ?? "").test("  schema: value"),
    ).toBe(false);
  });

  test("covers declarations in every repository .sb example", () => {
    const files: string[] = [];
    const collect = (directory: string): void => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const full = join(directory, entry.name);
        if (entry.isDirectory()) collect(full);
        else if (entry.name.endsWith(".sb")) files.push(full);
      }
    };
    collect(join(ROOT, "examples"));
    collect(join(ROOT, "ci"));

    const declarationPatterns = [
      "declaration-private-flow",
      "declaration-flow",
      "declaration-schema",
      "declaration-agent",
      "declaration-provider",
      "declaration-check",
      "declaration-capability",
      "declaration-edition",
    ].map((name) => new RegExp(rule(name).match ?? ""));

    for (const file of files) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        const starts =
          /^\s*(?:(?:schema|agent|provider|flow|check|vcs|forge|sandbox)\s+[A-Za-z_]\w*\s*[{(]|private\s+flow\s+[A-Za-z_]\w*\s*\(|edition\b)/.test(
            line,
          );
        if (!starts) continue;
        expect(
          declarationPatterns.some((pattern) => pattern.test(line)),
          `${file}: ${line}`,
        ).toBe(true);
      }
    }
  });
});

describe("sam TextMate lexical tokens", () => {
  test("comments and directives use diagnostic scopes", () => {
    expect(match("comments", 'let x = 1 // note "quoted"')[0]).toBe(
      '// note "quoted"',
    );
    expect(rule("comments").name).toBe("comment.line.double-slash.sam");

    const directive = match(
      "directives",
      'api_key: "x" @ignore(lint/literal-secret, lint/other)',
    );
    expect(directive[1]).toBe("@ignore");
    expect(directive[3]).toBe("lint/literal-secret, lint/other");
    expect(captureName("directives", 1)).toBe(
      "keyword.control.directive.ignore.sam",
    );
    expect(captureName("directives", 3)).toBe(
      "constant.language.diagnostic-code.sam",
    );
  });

  test("strings, templates, escapes and interpolation", () => {
    const double = match("string-double", 'say "hola \\"mundo\\""');
    expect(double[0]).toBe('"hola \\"mundo\\""');
    expect(rule("string-double").name).toBe("string.quoted.double.sam");

    const single = match("string-single", "say 'it\\'s'");
    expect(single[0]).toBe("'it\\'s'");
    expect(rule("string-single").name).toBe("string.quoted.single.sam");

    expect(rule("template").begin).toBe("`");
    expect(rule("template").end).toBe("`");
    expect(rule("template").name).toBe("string.template.sam");
    expect(rule("template-escape").name).toBe("constant.character.escape.sam");
    expect(rule("template-expression").begin).toBe("\\$\\{");
    expect(rule("template-expression").end).toBe("\\}");
  });

  test("numbers, durations, booleans and builtins", () => {
    expect(match("durations", "timeout: 30s")[0]).toBe("30s");
    expect(match("durations", "timeout: 500ms")[0]).toBe("500ms");
    expect(match("numbers", "temperature: 0.25")[0]).toBe("0.25");
    expect(match("constants", "strict_schema: true")[0]).toBe("true");
    expect(match("constants", "ordered: false")[0]).toBe("false");

    const env = match("builtins", 'api_key: env("KEY")');
    expect(env[0]).toBe("env");
    expect(rule("builtins").name).toBe("support.function.builtin.sam");
    expect(
      new RegExp(rule("builtins").match ?? "").test("env: value"),
    ).toBe(false);
    expect(match("builtins", "chunk(text, 100)")[0]).toBe("chunk");
    expect(match("builtins", 'file("x.md")')[0]).toBe("file");
  });

  test("keywords, property names, types, operators and punctuation", () => {
    const control = [
      "if",
      "else",
      "for",
      "in",
      "return",
      "yield",
      "break",
      "continue",
      "stop",
      "loop",
      "with",
      "use",
      "check",
    ];
    for (const keyword of control) {
      expect(match("keyword-control", `${keyword} x`)[0]).toBe(keyword);
    }
    expect(match("keyword-let", "let x = 1")[0]).toBe("let");
    expect(match("keyword-modifier", "use unsafe Agent(x)")[0]).toBe("unsafe");
    expect(match("keyword-modifier", "private flow helper()")[0]).toBe("private");
    expect(rule("keyword-control").name).toBe("keyword.control.sam");

    expect(match("property-names", "  provider: Main,")[0]).toBe("provider");
    expect(match("property-names", "  parallel: 3,")[0]).toBe("parallel");
    expect(match("property-names", "  max_rounds: 3")[0]).toBe("max_rounds");

    expect(match("types", "message: string")[0]).toBe("string");
    expect(match("types", "x: number[]")[0]).toBe("number");
    expect(match("types", "ok: boolean")[0]).toBe("boolean");
    expect(match("type-names", "use Assistant<Reply>")[0]).toBe("Assistant");
    expect(rule("types").name).toBe("support.type.primitive.sam");

    expect(match("operators", "a == b")[0]).toBe("==");
    expect(match("operators", "a != b")[0]).toBe("!=");
    expect(match("operators", "!result.ok")[0]).toBe("!");
    expect(match("operators", "a | b")[0]).toBe("|");

    const punctuation = rule("punctuation").patterns ?? [];
    expect(punctuation.map((entry) => entry.name)).toEqual([
      "punctuation.section.block.sam",
      "punctuation.section.parens.sam",
      "punctuation.section.brackets.sam",
      "punctuation.separator.comma.sam",
      "punctuation.terminator.sam",
      "punctuation.separator.key-value.sam",
      "punctuation.accessor.sam",
    ]);
  });
});
