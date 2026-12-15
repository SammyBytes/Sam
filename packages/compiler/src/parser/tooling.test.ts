import { describe, expect, test } from "bun:test";
import { isDiagnosticError } from "@sam-lang/diagnostics";
import { tokenize } from "../lexer";
import { Parser, validateProgram } from "./index";
import type { ASTNode, ProgramNode } from "./ast";

const declarations = `schema Reply {
  message: string
}

agent Assistant {
  provider: Local,
  model: "test"
}

provider Local {
  protocol: "openai-compatible",
  base_url: "http://localhost:1",
  api_key: "test"
}

check Tests {
  run: "bun test",
  cwd: ".",
  timeout: 30s
}

vcs Worktree {
  provider: git,
  mode: worktree
}

private flow helper(x: string) {
  return x
}
`;

function parseOnly(source: string): ProgramNode {
  return new Parser(tokenize(source)).parseOnly();
}

function declaration(program: ProgramNode, index: number): ASTNode {
  const node = program.body[index];
  if (!node) throw new Error(`missing declaration ${index}`);
  return node;
}

describe("Parser.parseOnly", () => {
  test("returns an AST for a semantically invalid program", () => {
    const source = "schema Bad { value: Missing }";

    const program = parseOnly(source);
    expect(program.body).toHaveLength(1);

    let thrown: unknown;
    try {
      validateProgram(program);
    } catch (error) {
      thrown = error;
    }
    expect(isDiagnosticError(thrown)).toBe(true);
    if (isDiagnosticError(thrown)) {
      expect(thrown.diagnostic.code).toBe("semantic");
      expect(thrown.diagnostic.message).toContain("undeclared type 'Missing'");
    }

    expect(() => new Parser(tokenize(source)).parse()).toThrow(/Missing/);
  });

  test("still throws syntax diagnostics", () => {
    expect(() => parseOnly("flow main( {")).toThrow();
  });

  test("parse() produces the same AST as parseOnly() for valid programs", () => {
    const validated = new Parser(tokenize(declarations)).parse();
    const parsed = parseOnly(declarations);

    expect(validated).toEqual(parsed);
  });
});

describe("declaration spans", () => {
  test("cover each declaration from its first keyword to the closing brace", () => {
    const program = parseOnly(declarations);

    expect(declaration(program, 0)).toMatchObject({
      type: "SchemaDeclaration",
      span: {
        start: { line: 1, column: 1 },
        end: { line: 3, column: 2 },
      },
      nameSpan: {
        start: { line: 1, column: 8 },
        end: { line: 1, column: 13 },
      },
    });

    expect(declaration(program, 1)).toMatchObject({
      type: "AgentDeclaration",
      span: {
        start: { line: 5, column: 1 },
        end: { line: 8, column: 2 },
      },
      nameSpan: {
        start: { line: 5, column: 7 },
        end: { line: 5, column: 16 },
      },
    });

    expect(declaration(program, 2)).toMatchObject({
      type: "ProviderDeclaration",
      span: {
        start: { line: 10, column: 1 },
        end: { line: 14, column: 2 },
      },
      nameSpan: {
        start: { line: 10, column: 10 },
        end: { line: 10, column: 15 },
      },
    });

    expect(declaration(program, 3)).toMatchObject({
      type: "CheckDeclaration",
      span: {
        start: { line: 16, column: 1 },
        end: { line: 20, column: 2 },
      },
      nameSpan: {
        start: { line: 16, column: 7 },
        end: { line: 16, column: 12 },
      },
    });

    expect(declaration(program, 4)).toMatchObject({
      type: "CapabilityDeclaration",
      span: {
        start: { line: 22, column: 1 },
        end: { line: 25, column: 2 },
      },
      nameSpan: {
        start: { line: 22, column: 5 },
        end: { line: 22, column: 13 },
      },
    });
  });

  test("a private flow span starts at `private` and nameSpan at the name", () => {
    const program = parseOnly("private flow helper(x: string) { return x }");

    expect(declaration(program, 0)).toMatchObject({
      type: "FlowDeclaration",
      isPrivate: true,
      span: {
        start: { line: 1, column: 1 },
        end: { line: 1, column: 44 },
      },
      nameSpan: {
        start: { line: 1, column: 14 },
        end: { line: 1, column: 20 },
      },
    });
  });

  test("records spans for schema fields and capability properties", () => {
    const schema = declaration(
      parseOnly("schema Reply {\n  message: string\n}"),
      0,
    );
    expect(schema.type).toBe("SchemaDeclaration");
    if (schema.type === "SchemaDeclaration") {
      expect(schema.fields[0]?.span).toEqual({
        start: { line: 2, column: 3 },
        end: { line: 2, column: 18 },
      });
    }

    const capability = declaration(
      parseOnly('vcs Worktree {\n  provider: git,\n  verify: ["bun test"]\n}'),
      0,
    );
    expect(capability.type).toBe("CapabilityDeclaration");
    if (capability.type === "CapabilityDeclaration") {
      expect(capability.properties[0]?.span).toEqual({
        start: { line: 2, column: 3 },
        end: { line: 2, column: 16 },
      });
      expect(capability.properties[1]?.span).toEqual({
        start: { line: 3, column: 3 },
        end: { line: 3, column: 23 },
      });
    }
  });

  test("counts columns in UTF-16 code units", () => {
    const program = parseOnly('flow main() {\n  return "😀"\n}');
    const flow = declaration(program, 0);

    expect(flow.type).toBe("FlowDeclaration");
    if (flow.type === "FlowDeclaration") {
      expect(flow.span).toEqual({
        start: { line: 1, column: 1 },
        end: { line: 3, column: 2 },
      });
    }
  });
});
