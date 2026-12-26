import { test, expect } from "bun:test";
import { Parser, tokenize } from "@sam-lang/compiler";

/**
 * Removes `span` fields so AST shape assertions stay independent of positions.
 *
 * @remarks
 * Spans are tested directly in the analyzer and diagnostics suites. Structural
 * tests care about the node shape, not where it sits in the source.
 */
function withoutSpans<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => withoutSpans(item)) as T;
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "span" && !key.endsWith("Span"))
        .map(([key, item]) => [key, withoutSpans(item)]),
    ) as T;
  }
  return value;
}

test("should build a valid AST from an empty public flow", () => {
  const code = `flow Basic() {}`;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  expect(ast.type).toBe("Program");
  expect(ast.body.length).toBe(1);

  const flow = ast.body[0];
  expect(flow.type).toBe("FlowDeclaration");

  if (flow.type === "FlowDeclaration") {
    expect(flow.name).toBe("Basic");
    expect(flow.isPrivate).toBe(false);
    expect(flow.params).toEqual([]);
    expect(flow.body).toEqual([]);
  }
});

test("should parse a private flow with typed parameters", () => {
  const code = `private flow Audit(target: string, retries: number) {}`;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  const flow = ast.body[0];
  expect(flow.type).toBe("FlowDeclaration");

  if (flow.type === "FlowDeclaration") {
    expect(flow.name).toBe("Audit");
    expect(flow.isPrivate).toBe(true);
    expect(withoutSpans(flow.params)).toEqual([
      { name: "target", type: { kind: "BaseType", name: "string" } },
      { name: "retries", type: { kind: "BaseType", name: "number" } },
    ]);
  }
});

test("should parse array type annotations (T[]) in schema fields and flow parameters", () => {
  const code = `
    schema Item {
      name: string
    }

    schema Report {
      tags: string[]
      scores: number[][]
      items: Item[]
    }

    flow Process(tags: string[], matrix: number[][], items: Item[]) {}
  `;

  const ast = new Parser(tokenize(code)).parse();

  const report = ast.body[1];
  if (report?.type === "SchemaDeclaration") {
    expect(withoutSpans(report.fields.map((field) => field.fieldType))).toEqual([
      {
        kind: "ArrayType",
        elementType: { kind: "BaseType", name: "string" },
      },
      {
        kind: "ArrayType",
        elementType: {
          kind: "ArrayType",
          elementType: { kind: "BaseType", name: "number" },
        },
      },
      {
        kind: "ArrayType",
        elementType: { kind: "BaseType", name: "Item" },
      },
    ]);
  } else {
    throw new Error("Expected a schema declaration");
  }

  const flow = ast.body[2];
  if (flow?.type === "FlowDeclaration") {
    expect(withoutSpans(flow.params)).toEqual([
      {
        name: "tags",
        type: {
          kind: "ArrayType",
          elementType: { kind: "BaseType", name: "string" },
        },
      },
      {
        name: "matrix",
        type: {
          kind: "ArrayType",
          elementType: {
            kind: "ArrayType",
            elementType: { kind: "BaseType", name: "number" },
          },
        },
      },
      {
        name: "items",
        type: {
          kind: "ArrayType",
          elementType: { kind: "BaseType", name: "Item" },
        },
      },
    ]);
  } else {
    throw new Error("Expected a flow declaration");
  }
});

test("should parse vcs/forge capabilities and agent references", () => {
  const code = `
    vcs Worktree {
      provider: git,
      mode: worktree,
      root: "..",
      base: "main"
    }

    forge Origin {
      provider: github,
      auth: app
    }

    agent Fixer {
      runner: mock,
      workspace: ".",
      capabilities: [Worktree, Origin]
    }
  `;

  const ast = new Parser(tokenize(code)).parse();

  expect(withoutSpans(ast.body[0])).toEqual({
    type: "CapabilityDeclaration",
    kind: "vcs",
    name: "Worktree",
    properties: [
      {
        type: "CapabilityProperty",
        name: "provider",
        value: { type: "Identifier", value: "git" },
      },
      {
        type: "CapabilityProperty",
        name: "mode",
        value: { type: "Identifier", value: "worktree" },
      },
      {
        type: "CapabilityProperty",
        name: "root",
        value: { type: "StringLiteral", value: ".." },
      },
      {
        type: "CapabilityProperty",
        name: "base",
        value: { type: "StringLiteral", value: "main" },
      },
    ],
  });

  const agent = ast.body[2];
  if (agent?.type === "AgentDeclaration") {
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "capabilities",
      value: { type: "CapabilityList", value: ["Worktree", "Origin"] },
    });
  } else {
    throw new Error("Expected an agent declaration");
  }
});

test("should reject unknown capability kinds and duplicate capabilities", () => {
  expect(() => new Parser(tokenize(`git Main { provider: git }`)).parse()).toThrow(
    /Unknown capability kind 'git'/,
  );

  expect(() =>
    new Parser(
      tokenize(`
        agent Fixer {
          runner: mock,
          workspace: ".",
          capabilities: [Worktree, Worktree]
        }
      `),
    ).parse(),
  ).toThrow(/Duplicate capability 'Worktree'/);
});

test("should reject undeclared capability references", () => {
  const code = `
    agent Fixer {
      runner: mock,
      workspace: ".",
      capabilities: [Missing]
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /undeclared capability 'Missing'/,
  );
});

test("should parse verify commands and reject invalid verify lists", () => {
  const ast = new Parser(
    tokenize(`
      vcs Worktree {
        provider: git,
        mode: worktree,
        verify: ["bun test", "bun run typecheck"]
      }
    `),
  ).parse();

  expect(withoutSpans(ast.body[0])).toEqual({
    type: "CapabilityDeclaration",
    kind: "vcs",
    name: "Worktree",
    properties: [
      {
        type: "CapabilityProperty",
        name: "provider",
        value: { type: "Identifier", value: "git" },
      },
      {
        type: "CapabilityProperty",
        name: "mode",
        value: { type: "Identifier", value: "worktree" },
      },
      {
        type: "CapabilityProperty",
        name: "verify",
        value: {
          type: "StringList",
          value: ["bun test", "bun run typecheck"],
        },
      },
    ],
  });

  expect(() =>
    new Parser(tokenize(`vcs Worktree { provider: git, verify: [] }`)).parse(),
  ).toThrow(/at least one command/);

  expect(() =>
    new Parser(
      tokenize(`vcs Worktree { provider: git, verify: "bun test" }`),
    ).parse(),
  ).toThrow(/must be a list of strings/);

  expect(() =>
    new Parser(
      tokenize(`vcs Worktree { provider: git, verify: [""] }`),
    ).parse(),
  ).toThrow(/cannot be empty/);
});

test("should reject publish without a worktree", () => {
  expect(() =>
    new Parser(
      tokenize(`vcs Worktree { provider: git, publish: commit }`),
    ).parse(),
  ).toThrow(/requires 'mode: worktree'/);

  expect(() =>
    new Parser(
      tokenize(`
        vcs Worktree { provider: git, mode: worktree, publish: pr }
        forge Origin { provider: github, auth: token }
      `),
    ).parse(),
  ).not.toThrow();
});

test("should parse draft and keep on vcs", () => {
  const ast = new Parser(
    tokenize(`
      vcs Review {
        provider: git,
        mode: worktree,
        publish: pr,
        draft: true,
        keep: never
      }
    `),
  ).parse();

  const capability = ast.body[0];
  if (capability?.type !== "CapabilityDeclaration") {
    throw new Error("Expected a capability declaration");
  }

  expect(withoutSpans(capability)).toEqual({
    type: "CapabilityDeclaration",
    kind: "vcs",
    name: "Review",
    properties: [
      {
        type: "CapabilityProperty",
        name: "provider",
        value: { type: "Identifier", value: "git" },
      },
      {
        type: "CapabilityProperty",
        name: "mode",
        value: { type: "Identifier", value: "worktree" },
      },
      {
        type: "CapabilityProperty",
        name: "publish",
        value: { type: "Identifier", value: "pr" },
      },
      {
        type: "CapabilityProperty",
        name: "draft",
        value: { type: "BooleanLiteral", value: true },
      },
      {
        type: "CapabilityProperty",
        name: "keep",
        value: { type: "Identifier", value: "never" },
      },
    ],
  });
});

test("should reject invalid draft and keep combinations", () => {
  expect(() =>
    new Parser(
      tokenize(`
        vcs Review { provider: git, mode: worktree, publish: pr, draft: "yes" }
      `),
    ).parse(),
  ).toThrow(/must be true or false/);

  expect(() =>
    new Parser(
      tokenize(`
        vcs Review { provider: git, mode: worktree, publish: commit, draft: true }
      `),
    ).parse(),
  ).toThrow(/requires 'publish: pr'/);

  expect(() =>
    new Parser(
      tokenize(`
        vcs Review { provider: git, mode: worktree, publish: pr, draft: true, keep: sometimes }
      `),
    ).parse(),
  ).toThrow(/Invalid 'keep' value/);

  expect(() =>
    new Parser(
      tokenize(`vcs Review { provider: git, keep: always }`),
    ).parse(),
  ).toThrow(/requires 'mode: worktree'/);

  expect(() =>
    new Parser(
      tokenize(`forge Origin { provider: github, draft: true }`),
    ).parse(),
  ).toThrow(/Unknown property 'draft'/);
});

test("should parse enum type annotations in schema fields and flow parameters", () => {
  const code = `
    schema Verdict {
      verdict: "code_bug" | "test_wrong" | "spec_ambiguous"
      fallbacks: "a" | "b"[]
    }

    flow Review(verdict: "pass" | "fail") {}
  `;

  const ast = new Parser(tokenize(code)).parse();

  const schema = ast.body[0];
  if (schema?.type === "SchemaDeclaration") {
    expect(withoutSpans(schema.fields.map((field) => field.fieldType))).toEqual([
      {
        kind: "EnumType",
        values: ["code_bug", "test_wrong", "spec_ambiguous"],
      },
      {
        kind: "ArrayType",
        elementType: { kind: "EnumType", values: ["a", "b"] },
      },
    ]);
  } else {
    throw new Error("Expected a schema declaration");
  }

  const flow = ast.body[1];
  if (flow?.type === "FlowDeclaration") {
    expect(withoutSpans(flow.params)).toEqual([
      {
        name: "verdict",
        type: { kind: "EnumType", values: ["pass", "fail"] },
      },
    ]);
  } else {
    throw new Error("Expected a flow declaration");
  }
});

test("should reject duplicate enum values", () => {
  const duplicate = `schema Verdict { verdict: "a" | "a" }`;

  expect(() => new Parser(tokenize(duplicate)).parse()).toThrow(
    /repeats enum value 'a'/,
  );
});

test("should throw SyntaxError on malformed array type annotations", () => {
  const missingBracket = `flow Bad(items: string[) {}`;
  const unexpectedInnerType = `flow Bad(items: string[number]) {}`;

  expect(() => new Parser(tokenize(missingBracket)).parse()).toThrow(
    "Expected ']' after '[' in type annotation",
  );
  expect(() => new Parser(tokenize(unexpectedInnerType)).parse()).toThrow(
    "Expected ']' after '[' in type annotation",
  );
});

test("should reject arrays of undeclared types in schema fields and flow parameters", () => {
  const schemaCase = `schema Report { items: Missing[] }`;
  const flowCase = `flow Process(items: Missing[]) {}`;

  expect(() => new Parser(tokenize(schemaCase)).parse()).toThrow(
    /undeclared type 'Missing'/,
  );
  expect(() => new Parser(tokenize(flowCase)).parse()).toThrow(
    /undeclared type 'Missing'/,
  );
});

test("should parse array literals, including empty and nested arrays", () => {
  const code = `
    flow Lists() {
      let values = [1, 2, 3]
      let empty = []
      let nested = [[1], [2, 3]]
      return values
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const flow = ast.body[0];

  if (flow?.type === "FlowDeclaration") {
    expect(withoutSpans(flow.body[0])).toEqual({
      type: "LetStatement",
      name: "values",
      value: {
        type: "ArrayExpression",
        elements: [
          { type: "Literal", value: 1 },
          { type: "Literal", value: 2 },
          { type: "Literal", value: 3 },
        ],
      },
    });
    expect(withoutSpans(flow.body[1])).toEqual({
      type: "LetStatement",
      name: "empty",
      value: { type: "ArrayExpression", elements: [] },
    });
    expect(withoutSpans(flow.body[2])).toEqual({
      type: "LetStatement",
      name: "nested",
      value: {
        type: "ArrayExpression",
        elements: [
          {
            type: "ArrayExpression",
            elements: [{ type: "Literal", value: 1 }],
          },
          {
            type: "ArrayExpression",
            elements: [
              { type: "Literal", value: 2 },
              { type: "Literal", value: 3 },
            ],
          },
        ],
      },
    });
  } else {
    throw new Error("Expected a flow declaration");
  }
});

test("should throw SyntaxError on malformed array literals", () => {
  const missingBracket = `flow Bad() { let values = [1, 2 }`;
  const doubleComma = `flow Bad() { let values = [1,,2] }`;

  expect(() => new Parser(tokenize(missingBracket)).parse()).toThrow();
  expect(() => new Parser(tokenize(doubleComma)).parse()).toThrow();
});

test("should parse LetStatement and ExpressionStatement inside flow body", () => {
  const code = `
    flow Copy(source: string) {
      let backup = source
      backup
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  const flow = ast.body[0];
  expect(flow.type).toBe("FlowDeclaration");

  if (flow.type === "FlowDeclaration") {
    expect(flow.body).toHaveLength(2);
    expect(withoutSpans(flow.body[0])).toEqual({
      type: "LetStatement",
      name: "backup",
      value: {
        type: "Identifier",
        name: "source",
      },
    });
    expect(withoutSpans(flow.body[1])).toEqual({
      type: "ExpressionStatement",
      expression: {
        type: "Identifier",
        name: "backup",
      },
    });
  }
});

test("should throw SyntaxError on invalid flow parameters or let syntax", () => {
  const missingComma = `flow Bad(a: string b: number) {}`;
  const trailingComma = `flow Bad(a: string,) {}`;
  const missingEquals = `flow Bad() { let x y }`;

  expect(() => new Parser(tokenize(missingComma)).parse()).toThrow();
  expect(() => new Parser(tokenize(trailingComma)).parse()).toThrow();
  expect(() => new Parser(tokenize(missingEquals)).parse()).toThrow();
});
test("should parse primitive literals (string, number, boolean) in let statements", () => {
  const code = `
    flow Config() {
      let greeting = "hello"
      let maxRetries = 3
      let isEnabled = true
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  const flow = ast.body[0];
  expect(flow.type).toBe("FlowDeclaration");

  if (flow.type === "FlowDeclaration") {
    expect(flow.body).toHaveLength(3);
    expect(withoutSpans(flow.body[0])).toEqual({
      type: "LetStatement",
      name: "greeting",
      value: { type: "Literal", value: "hello" },
    });
    expect(withoutSpans(flow.body[1])).toEqual({
      type: "LetStatement",
      name: "maxRetries",
      value: { type: "Literal", value: 3 },
    });
    expect(withoutSpans(flow.body[2])).toEqual({
      type: "LetStatement",
      name: "isEnabled",
      value: { type: "Literal", value: true },
    });
  }
});

test("should parse IfStatement with else branch and ReturnStatement", () => {
  const code = `
    flow Check(isReady: boolean) {
      if (isReady) {
        return "ok"
      } else {
        return false
      }
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  const flow = ast.body[0];
  expect(flow.type).toBe("FlowDeclaration");

  if (flow.type === "FlowDeclaration") {
    expect(flow.body).toHaveLength(1);
    expect(withoutSpans(flow.body[0])).toEqual({
      type: "IfStatement",
      condition: { type: "Identifier", name: "isReady" },
      thenBranch: [
        {
          type: "ReturnStatement",
          value: { type: "Literal", value: "ok" },
        },
      ],
      elseBranch: [
        {
          type: "ReturnStatement",
          value: { type: "Literal", value: false },
        },
      ],
    });
  }
});

test("should parse IfStatement without else and empty ReturnStatement", () => {
  const code = `
    flow Guard(skip: boolean) {
      if (skip) {
        return
      }
      return 1
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  const flow = ast.body[0];
  expect(flow.type).toBe("FlowDeclaration");

  if (flow.type === "FlowDeclaration") {
    expect(flow.body).toHaveLength(2);
    expect(withoutSpans(flow.body[0])).toEqual({
      type: "IfStatement",
      condition: { type: "Identifier", name: "skip" },
      thenBranch: [
        {
          type: "ReturnStatement",
          value: undefined,
        },
      ],
      elseBranch: undefined,
    });
    expect(withoutSpans(flow.body[1])).toEqual({
      type: "ReturnStatement",
      value: { type: "Literal", value: 1 },
    });
  }
});

test("should throw SyntaxError on malformed if statements", () => {
  const missingParens = `flow Bad(x: boolean) { if x { return } }`;
  const missingBlock = `flow Bad(x: boolean) { if (x) return }`;

  expect(() => new Parser(tokenize(missingParens)).parse()).toThrow();
  expect(() => new Parser(tokenize(missingBlock)).parse()).toThrow();
});

test("should parse MemberExpression for nested property access", () => {
  const code = `
    flow Inspect(audit: string) {
      let level = audit.value.risk_level
      return level
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  const flow = ast.body[0];
  expect(flow.type).toBe("FlowDeclaration");

  if (flow.type === "FlowDeclaration") {
    expect(withoutSpans(flow.body[0])).toEqual({
      type: "LetStatement",
      name: "level",
      value: {
        type: "MemberExpression",
        object: {
          type: "MemberExpression",
          object: { type: "Identifier", name: "audit" },
          property: "value",
        },
        property: "risk_level",
      },
    });
  }
});

test("should parse UnaryExpression (!) and BinaryExpression (==, !=, <, >)", () => {
  const code = `
    flow Validate(res: string, count: number) {
      if (!res.ok) {
        return false
      }
      if (res.status != "error") {
        let isHigh = count > 10
        return isHigh
      }
      return res.code == 200
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  const flow = ast.body[0];
  expect(flow.type).toBe("FlowDeclaration");

  if (flow.type === "FlowDeclaration") {
    expect(flow.body).toHaveLength(3);

    // 1. if (!res.ok)
    expect(withoutSpans(flow.body[0])).toEqual({
      type: "IfStatement",
      condition: {
        type: "UnaryExpression",
        operator: "!",
        argument: {
          type: "MemberExpression",
          object: { type: "Identifier", name: "res" },
          property: "ok",
        },
      },
      thenBranch: [
        {
          type: "ReturnStatement",
          value: { type: "Literal", value: false },
        },
      ],
      elseBranch: undefined,
    });

    // 2. if (res.status != "error")
    expect(withoutSpans(flow.body[1])).toEqual({
      type: "IfStatement",
      condition: {
        type: "BinaryExpression",
        operator: "!=",
        left: {
          type: "MemberExpression",
          object: { type: "Identifier", name: "res" },
          property: "status",
        },
        right: { type: "Literal", value: "error" },
      },
      thenBranch: [
        {
          type: "LetStatement",
          name: "isHigh",
          value: {
            type: "BinaryExpression",
            operator: ">",
            left: { type: "Identifier", name: "count" },
            right: { type: "Literal", value: 10 },
          },
        },
        {
          type: "ReturnStatement",
          value: { type: "Identifier", name: "isHigh" },
        },
      ],
      elseBranch: undefined,
    });

    // 3. return res.code == 200
    expect(withoutSpans(flow.body[2])).toEqual({
      type: "ReturnStatement",
      value: {
        type: "BinaryExpression",
        operator: "==",
        left: {
          type: "MemberExpression",
          object: { type: "Identifier", name: "res" },
          property: "code",
        },
        right: { type: "Literal", value: 200 },
      },
    });
  }
});

test("should throw SyntaxError on incomplete binary or member expressions", () => {
  const trailingDot = `flow Bad(a: any) { let x = a. }`;
  const missingRightSide = `flow Bad(a: number) { if (a == ) { return } }`;

  expect(() => new Parser(tokenize(trailingDot)).parse()).toThrow();
  expect(() => new Parser(tokenize(missingRightSide)).parse()).toThrow();
});

test("should parse safe and unsafe UseExpression inside flow body", () => {
  const code = `
    flow RunAudit(target: string) {
      let safeRes = use SecurityAuditor<AuditReport>(target)
      let rawRes = use unsafe QuickSummarizer("summarize this")
      return safeRes.value
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  const flow = ast.body[0];
  expect(flow.type).toBe("FlowDeclaration");

  if (flow.type === "FlowDeclaration") {
    expect(flow.body).toHaveLength(3);

    // 1. Safe use: use SecurityAuditor<AuditReport>(target)
    expect(withoutSpans(flow.body[0])).toEqual({
      type: "LetStatement",
      name: "safeRes",
      value: {
        type: "UseExpression",
        variant: "safe",
        agentName: "SecurityAuditor",
        schema: "AuditReport",
        inputPrompt: { type: "Identifier", name: "target" },
      },
    });

    // 2. Unsafe use: use unsafe QuickSummarizer("summarize this")
    expect(withoutSpans(flow.body[1])).toEqual({
      type: "LetStatement",
      name: "rawRes",
      value: {
        type: "UseExpression",
        variant: "unsafe",
        agentName: "QuickSummarizer",
        schema: undefined,
        inputPrompt: { type: "Literal", value: "summarize this" },
      },
    });
  }
});

test("should parse template literals with interpolated expressions", () => {
  const code = `
    flow BuildPrompt(draft: string, reviewer: string) {
      let prompt = \`Review from \${reviewer}: \${draft}\`
      return prompt
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const flow = ast.body[0];

  expect(flow.type).toBe("FlowDeclaration");
  if (flow.type === "FlowDeclaration") {
    const statement = flow.body[0];
    expect(statement.type).toBe("LetStatement");
    if (statement.type === "LetStatement") {
      expect(withoutSpans(statement.value)).toEqual({
        type: "TemplateLiteral",
        quasis: [
          { type: "TemplateElement", value: "Review from " },
          { type: "TemplateElement", value: ": " },
          { type: "TemplateElement", value: "" },
        ],
        expressions: [
          { type: "Identifier", name: "reviewer" },
          { type: "Identifier", name: "draft" },
        ],
      });
    }
  }
});

test("should throw SyntaxError on invalid UseExpression schema combinations", () => {
  const safeWithoutSchema = `flow Bad() { let x = use Auditor("hi") }`;
  const unsafeWithSchema = `flow Bad() { let x = use unsafe Auditor<Report>("hi") }`;

  expect(() => new Parser(tokenize(safeWithoutSchema)).parse()).toThrow();
  expect(() => new Parser(tokenize(unsafeWithSchema)).parse()).toThrow();
});

test("should parse a valid ProviderDeclaration connected to an AgentDeclaration", () => {
  const code = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
      api_key: env("GROQ_API_KEY")
    }

    agent Reviewer {
      provider: Groq
      model: "llama-3.3-70b-versatile"
      system_prompt: "You are a strict security auditor."
      temperature: 0.1
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();

  expect(ast.type).toBe("Program");
  expect(ast.body).toHaveLength(2);

  const provider = ast.body[0];
  expect(provider.type).toBe("ProviderDeclaration");

  if (provider.type === "ProviderDeclaration") {
    expect(provider.name).toBe("Groq");
    expect(withoutSpans(provider.properties)).toEqual([
      {
        type: "ProviderProperty",
        name: "protocol",
        value: { type: "StringLiteral", value: "openai-compatible" },
      },
      {
        type: "ProviderProperty",
        name: "base_url",
        value: {
          type: "StringLiteral",
          value: "https://api.groq.com/openai/v1",
        },
      },
      {
        type: "ProviderProperty",
        name: "api_key",
        value: { type: "EnvLiteral", value: "GROQ_API_KEY" },
      },
    ]);
  }

  const agent = ast.body[1];
  expect(agent.type).toBe("AgentDeclaration");

  if (agent.type === "AgentDeclaration") {
    expect(agent.name).toBe("Reviewer");
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "provider",
      value: { type: "Identifier", value: "Groq" },
    });
  }
});

test("should allow env() for agent model, workspace, and system_prompt", () => {
  const code = `
    agent LocalAgent {
      runner: opencode
      workspace: env("AGENT_WORKSPACE")
      model: env("AGENT_MODEL")
      system_prompt: env("AGENT_SYSTEM_PROMPT")
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const agent = ast.body[0];

  expect(agent.type).toBe("AgentDeclaration");
  if (agent.type === "AgentDeclaration") {
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "workspace",
      value: { type: "EnvLiteral", value: "AGENT_WORKSPACE" },
    });
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "model",
      value: { type: "EnvLiteral", value: "AGENT_MODEL" },
    });
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "system_prompt",
      value: { type: "EnvLiteral", value: "AGENT_SYSTEM_PROMPT" },
    });
  }
});

test("should throw on invalid or incomplete ProviderDeclaration properties", () => {
  const missingBaseUrl = `
    provider Groq {
      protocol: "openai-compatible"
    }
  `;

  const invalidProtocol = `
    provider Groq {
      protocol: "unsupported-protocol"
      base_url: "https://api.groq.com/openai/v1"
    }
  `;

  const unknownProperty = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
      model: "llama-3.3-70b-versatile"
    }
  `;

  const duplicateProperty = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
      base_url: "https://api.groq.com/openai/v2"
    }
  `;

  expect(() => new Parser(tokenize(missingBaseUrl)).parse()).toThrow();
  expect(() => new Parser(tokenize(invalidProtocol)).parse()).toThrow();
  expect(() => new Parser(tokenize(unknownProperty)).parse()).toThrow();
  expect(() => new Parser(tokenize(duplicateProperty)).parse()).toThrow();
});

test("should enforce strict agent rules when using provider vs runner", () => {
  const bothProviderAndRunner = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
    }
    agent BadAgent {
      provider: Groq
      runner: opencode
      model: "llama-3.3-70b-versatile"
    }
  `;

  const neitherProviderNorRunner = `
    agent OrphanAgent {
      model: "llama-3.3-70b-versatile"
    }
  `;

  const providerWithWorkspace = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
    }
    agent BadHttpAgent {
      provider: Groq
      model: "llama-3.3-70b-versatile"
      workspace: "./src"
    }
  `;

  const providerWithoutModel = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
    }
    agent ModelLessAgent {
      provider: Groq
    }
  `;

  expect(() => new Parser(tokenize(bothProviderAndRunner)).parse()).toThrow();
  expect(() =>
    new Parser(tokenize(neitherProviderNorRunner)).parse(),
  ).toThrow();
  expect(() => new Parser(tokenize(providerWithWorkspace)).parse()).toThrow();
  expect(() => new Parser(tokenize(providerWithoutModel)).parse()).toThrow();
});

test("should throw SemanticError on duplicate declarations, unknown providers, or unused providers", () => {
  const unknownProviderRef = `
    agent Reviewer {
      provider: NonExistentProvider
      model: "llama-3.3-70b-versatile"
    }
  `;

  const unusedProvider = `
    provider UnusedGroq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
    }

    flow Main() {}
  `;

  const duplicateIdentifier = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
    }

    agent Groq {
      provider: Groq
      model: "llama-3.3-70b-versatile"
    }
  `;

  expect(() => new Parser(tokenize(unknownProviderRef)).parse()).toThrow();
  expect(() => new Parser(tokenize(unusedProvider)).parse()).toThrow();
  expect(() => new Parser(tokenize(duplicateIdentifier)).parse()).toThrow();
});

test("should parse provider strict_schema and agent max_tokens and retries", () => {
  const code = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
      strict_schema: true
    }

    agent Reviewer {
      provider: Groq
      model: "openai/gpt-oss-20b"
      max_tokens: 2048
      retries: 3
      reasoning_effort: "low"
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const provider = ast.body[0];
  const agent = ast.body[1];

  if (provider?.type === "ProviderDeclaration") {
    expect(withoutSpans(provider.properties)).toContainEqual({
      type: "ProviderProperty",
      name: "strict_schema",
      value: { type: "BooleanLiteral", value: true },
    });
  } else {
    throw new Error("Expected a provider declaration");
  }

  if (agent?.type === "AgentDeclaration") {
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "max_tokens",
      value: { type: "NumberLiteral", value: 2048 },
    });
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "retries",
      value: { type: "NumberLiteral", value: 3 },
    });
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "reasoning_effort",
      value: { type: "StringLiteral", value: "low" },
    });
  } else {
    throw new Error("Expected an agent declaration");
  }
});

test("should reject invalid max_tokens and retries values", () => {
  const invalidCases = [
    `agent A { provider: Groq, model: "m", max_tokens: 0 }`,
    `agent A { provider: Groq, model: "m", max_tokens: 1.5 }`,
    `agent A { provider: Groq, model: "m", retries: -1 }`,
    `agent A { provider: Groq, model: "m", retries: 2.5 }`,
    `agent A { provider: Groq, model: "m", reasoning_effort: "extreme" }`,
    `agent A { provider: Groq, model: "m", reasoning_effort: 2 }`,
  ];

  for (const agentCode of invalidCases) {
    const code = `
      provider Groq {
        protocol: "openai-compatible"
        base_url: "https://api.groq.com/openai/v1"
      }
      ${agentCode}
    `;
    expect(() => new Parser(tokenize(code)).parse()).toThrow();
  }
});

test("should parse the agent max_input_chars property", () => {
  const code = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
    }

    agent Reviewer {
      provider: Groq
      model: "openai/gpt-oss-20b"
      max_input_chars: 8000
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const agent = ast.body[1];

  if (agent?.type === "AgentDeclaration") {
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "max_input_chars",
      value: { type: "NumberLiteral", value: 8000 },
    });
  } else {
    throw new Error("Expected an agent declaration");
  }
});

test("should accept max_input_chars for a local runner agent", () => {
  const code = `
    agent LocalReviewer {
      runner: opencode
      workspace: "./src"
      max_input_chars: 12000
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const agent = ast.body[0];

  if (agent?.type === "AgentDeclaration") {
    expect(withoutSpans(agent.properties)).toContainEqual({
      type: "AgentProperty",
      name: "max_input_chars",
      value: { type: "NumberLiteral", value: 12000 },
    });
  } else {
    throw new Error("Expected an agent declaration");
  }
});

test("should reject invalid max_input_chars values", () => {
  const invalidCases = [
    `agent A { provider: Groq, model: "m", max_input_chars: 0 }`,
    `agent A { provider: Groq, model: "m", max_input_chars: 1.5 }`,
    `agent A { provider: Groq, model: "m", max_input_chars: "8000" }`,
    `agent A { provider: Groq, model: "m", max_input_chars: true }`,
  ];

  for (const agentCode of invalidCases) {
    const code = `
      provider Groq {
        protocol: "openai-compatible"
        base_url: "https://api.groq.com/openai/v1"
      }
      ${agentCode}
    `;

    expect(() => new Parser(tokenize(code)).parse()).toThrow(
      /positive integer/,
    );
  }
});

test("should reject a non-boolean strict_schema provider property", () => {
  const code = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
      strict_schema: "yes"
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /strict_schema/,
  );
});
test("defaults the edition to 2026 when no directive is present", () => {
  const ast = new Parser(tokenize(`flow main() {}`)).parse();

  expect(ast.edition).toBe("2026");
});

test("accepts an edition directive at the top of the file", () => {
  const ast = new Parser(
    tokenize(`edition "2026"\n\nflow main() {}`),
  ).parse();

  expect(ast.edition).toBe("2026");
});

test("rejects an unsupported edition", () => {
  expect(() =>
    new Parser(tokenize(`edition "2099"\n\nflow main() {}`)).parse(),
  ).toThrow(/Unsupported edition '2099'/);
});

test("rejects an edition directive below another declaration", () => {
  const code = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
    }
    edition "2026"
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /'edition' directive must appear only once at the top of the file \(line 6, column 5\)/,
  );
});

test("reports the exact position of an edition directive that is not first", () => {
  const code = `flow main() {}\nedition "2026"`;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /'edition' directive must appear only once at the top of the file \(line 2, column 1\)/,
  );
});

test("should parse a Claude Code runner agent with runner options", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      model: "sonnet",
      permission_mode: "acceptEdits",
      max_turns: 4,
      fallback_model: "haiku",
      allowed_tools: "Read, Grep",
      disallowed_tools: "Bash",
      max_budget_usd: 2.5,
      bare: true,
      capabilities: [Worktree],
      permissions {
        allowed_models: "sonnet, haiku",
        allow_writes: true,
        allow_paths: "src/**, tests/**",
        auth: "api_key"
      }
    }

    vcs Worktree {
      provider: git,
      mode: worktree
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const agent = ast.body[0];
  expect(agent.type).toBe("AgentDeclaration");

  if (agent.type === "AgentDeclaration") {
    const props = new Map(
      agent.properties.map((prop) => [prop.name, prop.value.value]),
    );

    expect(props.get("runner")).toBe("claude");
    expect(props.get("permission_mode")).toBe("acceptEdits");
    expect(props.get("max_turns")).toBe(4);
    expect(props.get("fallback_model")).toBe("haiku");
    expect(props.get("allowed_tools")).toBe("Read, Grep");
    expect(props.get("disallowed_tools")).toBe("Bash");
    expect(props.get("max_budget_usd")).toBe(2.5);
    expect(props.get("bare")).toBe(true);
    expect(props.get("permissions")).toEqual({
      allowedModels: "sonnet, haiku",
      allowWrites: true,
      allowPaths: "src/**, tests/**",
      auth: "api_key",
    });
  }
});

test("rejects invalid Claude Code runner options", () => {
  const invalidProperties = [
    `permission_mode: "root"`,
    `max_turns: 0`,
    `max_budget_usd: 0`,
    `bare: "yes"`,
  ];

  for (const property of invalidProperties) {
    const code = `
      agent ClaudeReviewer {
        runner: claude,
        workspace: ".",
        ${property}
      }
    `;

    expect(() => new Parser(tokenize(code)).parse()).toThrow();
  }
});

test("rejects provider-only options on the claude runner", () => {
  for (const property of [`temperature: 0.2`, `max_tokens: 100`, `retries: 2`]) {
    const code = `
      agent ClaudeReviewer {
        runner: claude,
        workspace: ".",
        ${property}
      }
    `;

    expect(() => new Parser(tokenize(code)).parse()).toThrow(
      /not supported by runner 'claude'/,
    );
  }
});

test("rejects a write-capable permission mode without explicit write permission", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      permission_mode: "acceptEdits"
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/allow_writes: true/);
});

test("accepts a write-capable permission mode with explicit write permission", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      capabilities: [Worktree],
      permission_mode: "acceptEdits",
      permissions {
        allow_writes: true,
        allow_paths: "src/**, tests/**"
      }
    }

    vcs Worktree {
      provider: git,
      mode: worktree
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).not.toThrow();
});

test("rejects write permission without a path allow-list", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      permissions { allow_writes: true }
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/allow_paths/);
});

test("rejects write permission without a worktree vcs capability", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      permission_mode: "acceptEdits",
      permissions {
        allow_writes: true,
        allow_paths: "src/**"
      }
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/mode: worktree/);
});

test("rejects write permission without a write-capable permission mode", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      permissions {
        allow_writes: true,
        allow_paths: "src/**"
      }
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/permission_mode/);
});

test("rejects a path allow-list without write permission", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      permissions { allow_paths: "src/**" }
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /only meaningful with 'allow_writes: true'/,
  );
});

test("rejects a model outside the declared allow-list", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      model: "opus",
      permissions { allowed_models: "sonnet, haiku" }
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /model 'opus' is not in allowed_models/,
  );
});

test("rejects bare mode without API-key authentication", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      bare: true
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /bare: true.*API-key/,
  );
});

test("accepts bare mode with API-key authentication", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      bare: true,
      permissions { auth: "api_key" }
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).not.toThrow();
});

test("rejects the permissions block on a runner that cannot be held to it", () => {
  const code = `
    agent Rehearsal {
      runner: mock,
      workspace: ".",
      permissions { allow_writes: true }
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /only supported by runner 'claude'/,
  );
});

test("an opencode agent writes only with a write mode and allowed paths", () => {
  const parse = (body: string) => () =>
    new Parser(tokenize(`agent Fixer { runner: opencode, workspace: ".", ${body} }`)).parse();

  expect(parse(`permissions { allow_writes: true }`)).toThrow(/needs 'allow_paths'/);
  expect(parse(`permission_mode: "acceptEdits"`)).toThrow(/can write to the workspace/);
  expect(parse(`permission_mode: "bypassPermissions"`)).toThrow(/does not have permission_mode/);
});

test("rejects unknown permission keys", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      permissions { root: true }
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/Unknown permission/);
});

test("rejects a permissions value that is not a block", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      permissions: true
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/must be a block/);
});

test("accepts timeout on the claude runner", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      timeout: 60s
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).not.toThrow();
});

test("should parse a for-expression with a yield into a let statement", () => {
  const code = `
    flow Collect(items: string[]) {
      let results = for item in items {
        yield item
      }
      return results
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const flow = ast.body[0];

  expect(flow?.type).toBe("FlowDeclaration");

  if (flow?.type === "FlowDeclaration") {
    const letStatement = flow.body[0];
    expect(withoutSpans(letStatement)).toEqual({
      type: "LetStatement",
      name: "results",
      value: {
        type: "ForStatement",
        iterator: "item",
        iterable: { type: "Identifier", name: "items" },
        body: [
          {
            type: "YieldStatement",
            value: { type: "Identifier", name: "item" },
          },
        ],
      },
    });
  }
});

test("should reject a for-expression without a yield", () => {
  const code = `
    flow NoYield(items: string[]) {
      let results = for item in items {
        let copy = item
      }
      return results
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    "'for' expression in flow 'NoYield' must contain at least one 'yield' statement.",
  );
});

test("should reject yield outside a for-expression", () => {
  const code = `
    flow YieldOutside() {
      yield "value"
      return "done"
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    "'yield' in flow 'YieldOutside' can only be used inside a 'for' expression",
  );
});

test("rejects the unimplemented parallel(...) call expression", () => {
  const code = `
    flow FanOut(diff: string) {
      let result = parallel(use Auditor<Report>(diff))
      return result
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /Unexpected token 'parallel'/,
  );
});

test("should parse a for loop with parallel and ordered options", () => {
  const code = `
    flow RunParallel(items: string[], workers: number) {
      let orderedResults = for item in items with { parallel: 3, ordered: true } {
        yield item
      }
      let unorderedResults = for item in items with { parallel: workers, ordered: false } {
        yield item
      }
      for item in items with { parallel: 2 } {
        continue
      }
      return orderedResults
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const flow = ast.body[0];

  expect(flow?.type).toBe("FlowDeclaration");
  if (flow?.type === "FlowDeclaration") {
    const firstLet = flow.body[0];
    if (firstLet?.type === "LetStatement" && firstLet.value.type === "ForStatement") {
      expect(withoutSpans(firstLet.value.parallel)).toEqual({
        type: "Literal",
        value: 3,
      });
      expect(firstLet.value.ordered).toBe(true);
    }

    const secondLet = flow.body[1];
    if (secondLet?.type === "LetStatement" && secondLet.value.type === "ForStatement") {
      expect(withoutSpans(secondLet.value.parallel)).toEqual({
        type: "Identifier",
        name: "workers",
      });
      expect(secondLet.value.ordered).toBe(false);
    }

    const thirdStmt = flow.body[2];
    if (thirdStmt?.type === "ForStatement") {
      expect(withoutSpans(thirdStmt.parallel)).toEqual({
        type: "Literal",
        value: 2,
      });
      expect(thirdStmt.ordered).toBeUndefined();
    }
  }
});

test("should reject invalid parallel options, ordered without parallel, or break inside parallel loop", () => {
  const zeroParallel = `
    flow Bad() {
      for x in [1, 2] with { parallel: 0 } {
        let a = x
      }
    }
  `;

  const floatParallel = `
    flow Bad() {
      for x in [1, 2] with { parallel: 1.5 } {
        let a = x
      }
    }
  `;

  const orderedWithoutParallel = `
    flow Bad() {
      for x in [1, 2] with { ordered: false } {
        let a = x
      }
    }
  `;

  const breakInParallel = `
    flow Bad() {
      for x in [1, 2] with { parallel: 2 } {
        break
      }
    }
  `;

  expect(() => new Parser(tokenize(zeroParallel)).parse()).toThrow(/positive integer/);
  expect(() => new Parser(tokenize(floatParallel)).parse()).toThrow(/positive integer/);
  expect(() => new Parser(tokenize(orderedWithoutParallel)).parse()).toThrow(/ordered/);
  expect(() => new Parser(tokenize(breakInParallel)).parse()).toThrow(/break/);
});

test("should produce the same AST with or without line comments", () => {
  const withComments = `// Review the incoming diff.
schema CodeReview {
  // Whether the change is safe to merge.
  approved: boolean,
  risk_level: string, // low, medium, or high
  summary: string
}

agent Reviewer {
  runner: mock, // local deterministic runner
  workspace: "."
}

flow main(diff: string) {
  // Ask the reviewer for a structured verdict.
  let review = use Reviewer<CodeReview>(diff) // trailing comment
  return review.value
}`;

  const withoutComments = `schema CodeReview {
  approved: boolean,
  risk_level: string,
  summary: string
}

agent Reviewer {
  runner: mock,
  workspace: "."
}

flow main(diff: string) {
  let review = use Reviewer<CodeReview>(diff)
  return review.value
}`;

  const commentedAst = new Parser(tokenize(withComments)).parse();
  const plainAst = new Parser(tokenize(withoutComments)).parse();

  expect(withoutSpans(commentedAst)).toEqual(withoutSpans(plainAst));
});
test("rejects the removed isolate property", () => {
  const code = `
    agent IsolatedReviewer {
      runner: opencode,
      workspace: ".",
      isolate: isolate
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /'isolate' was removed\. Declare a 'vcs' capability with 'mode: worktree'/,
  );
});

test("rejects isolate on provider agents with a migration hint", () => {
  const code = `
    provider Groq {
      protocol: "openai-compatible",
      base_url: "https://api.groq.com/openai/v1",
      api_key: "test"
    }

    agent CloudAgent {
      provider: Groq,
      model: "test-model",
      isolate: isolate
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /'isolate' was removed/,
  );
});

test("accepts explicit duration units for timeout", () => {
  const code = `
    agent Fast {
      runner: mock,
      workspace: ".",
      timeout: 500ms
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const agent = ast.body[0]!;
  const timeout = agent.properties.find((p) => p.name === "timeout");
  expect(timeout?.value).toEqual({ type: "DurationLiteral", value: 500 });
});

test("rejects a bare timeout that is almost certainly milliseconds", () => {
  const code = `
    agent Slow {
      runner: mock,
      workspace: ".",
      timeout: 120000
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/explicit unit/);
});

test("rejects a timeout above the 24h ceiling", () => {
  const code = `
    agent Slow {
      runner: mock,
      workspace: ".",
      timeout: 86401s
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/24h/);
});

test("parses a check declaration and its invocation", () => {
  const code = `
    check Tests {
      run: "bun test",
      cwd: ".",
      timeout: 120s
    }

    flow main() {
      let run = check Tests
      return run.ok
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const declaration = ast.body[0]!;
  expect(declaration.type).toBe("CheckDeclaration");
  if (declaration.type !== "CheckDeclaration") return;

  expect(declaration.name).toBe("Tests");
  expect(declaration.command).toBe("bun test");
  expect(declaration.cwd).toBe(".");
  expect(declaration.timeoutMs).toBe(120_000);

  const flow = ast.body[1]!;
  expect(flow.type).toBe("FlowDeclaration");
  if (flow.type !== "FlowDeclaration") return;

  const statement = flow.body[0]!;
  expect(statement.type).toBe("LetStatement");
  if (statement.type !== "LetStatement") return;
  expect(withoutSpans(statement.value)).toEqual({
    type: "CheckExpression",
    checkName: "Tests",
  });
});

test("requires run, cwd and timeout on a check", () => {
  const missingRun = `
    check Tests {
      cwd: ".",
      timeout: 120s
    }
  `;
  expect(() => new Parser(tokenize(missingRun)).parse()).toThrow(/'run' is required/);

  const missingCwd = `
    check Tests {
      run: "bun test",
      timeout: 120s
    }
  `;
  expect(() => new Parser(tokenize(missingCwd)).parse()).toThrow(/'cwd' is required/);

  const missingTimeout = `
    check Tests {
      run: "bun test",
      cwd: "."
    }
  `;
  expect(() => new Parser(tokenize(missingTimeout)).parse()).toThrow(
    /'timeout' is required/,
  );
});

test("rejects unknown check properties", () => {
  const code = `
    check Tests {
      run: "bun test",
      cwd: ".",
      timeout: 120s,
      environment: "ci"
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/Unknown property/);
});

test("rejects a bare check timeout that is almost certainly milliseconds", () => {
  const code = `
    check Tests {
      run: "bun test",
      cwd: ".",
      timeout: 120000
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(/explicit unit/);
});

test("rejects an undeclared check invocation", () => {
  const code = `
    flow main() {
      let run = check Missing
      return run.ok
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /undeclared check 'Missing'/,
  );
});

test("reserves 'check' in edition 2026", () => {
  const code = `
    flow main() {
      let check = 1
      return check
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /Expected identifier after 'let'/,
  );
});

test("parses a bounded loop and its stop statements", () => {
  const code = `
    check Tests {
      run: "bun test",
      cwd: ".",
      timeout: 30s
    }

    flow main() {
      let repair = loop with { max_rounds: 3 } {
        let run = check Tests

        if (run.ok) {
          stop "passed", run
        }
      }

      return repair.stop_reason
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const flow = ast.body[1]!;
  expect(flow.type).toBe("FlowDeclaration");
  if (flow.type !== "FlowDeclaration") return;

  const statement = flow.body[0]!;
  expect(statement.type).toBe("LetStatement");
  if (statement.type !== "LetStatement") return;

  expect(statement.value.type).toBe("LoopExpression");
  if (statement.value.type !== "LoopExpression") return;

  expect(withoutSpans(statement.value.maxRounds)).toEqual({
    type: "Literal",
    value: 3,
  });

  const guard = statement.value.body[1]!;
  expect(guard.type).toBe("IfStatement");
  if (guard.type !== "IfStatement") return;

  const stop = guard.thenBranch[0]!;
  expect(stop.type).toBe("StopStatement");
  if (stop.type !== "StopStatement") return;

  expect(withoutSpans(stop.reason)).toEqual({
    type: "Literal",
    value: "passed",
  });
  expect(withoutSpans(stop.value)).toEqual({
    type: "Identifier",
    name: "run",
  });
});

test("requires max_rounds on a bounded loop", () => {
  const code = `
    flow main() {
      let repair = loop with { } {
        stop "passed"
      }
      return repair.stop_reason
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /'max_rounds' is required/,
  );
});

test("rejects unknown bounded loop options", () => {
  const code = `
    flow main() {
      let repair = loop with { max: 3 } {
        stop "passed"
      }
      return repair.stop_reason
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /Unknown option 'max'/,
  );
});

test("rejects a zero or negative max_rounds", () => {
  const zero = `
    flow main() {
      let repair = loop with { max_rounds: 0 } {
        stop "passed"
      }
      return repair.stop_reason
    }
  `;
  expect(() => new Parser(tokenize(zero)).parse()).toThrow(
    /'max_rounds'.*positive integer/,
  );
});

test("rejects stop outside a bounded loop", () => {
  const code = `
    flow main() {
      stop "passed"
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /'stop'.*bounded 'loop'/,
  );
});

test("rejects break inside a bounded loop", () => {
  const code = `
    flow main() {
      let repair = loop with { max_rounds: 2 } {
        break
      }
      return repair.stop_reason
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /cannot leave a bounded 'loop'/,
  );
});

test("rejects stop inside a for loop nested in a bounded loop", () => {
  const code = `
    flow main() {
      let repair = loop with { max_rounds: 2 } {
        for item in ["a"] {
          stop "passed"
        }
      }
      return repair.stop_reason
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /'stop'.*directly inside a bounded 'loop'/,
  );
});

test("requires exactly one argument on file()", () => {
  const code = `
    flow main() {
      return file()
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /Builtin 'file'.*expects 1 argument/,
  );
});

test("rejects an empty file() path", () => {
  const code = `
    flow main() {
      return file("")
    }
  `;

  expect(() => new Parser(tokenize(code)).parse()).toThrow(
    /expects a non-empty relative path/,
  );
});

test("verify_retries is a small whole number that needs verify", () => {
  const parse = (body: string) => () =>
    new Parser(tokenize(`vcs W { provider: git, mode: worktree, ${body} }`)).parse();

  expect(parse(`verify: ["bun test"], verify_retries: 5`)).not.toThrow();
  expect(parse(`verify: ["bun test"], verify_retries: 6`)).toThrow(/from 0 to 5/);
  expect(parse(`verify: ["bun test"], verify_retries: 1.5`)).toThrow(/from 0 to 5/);
  expect(parse(`verify_retries: 1`)).toThrow(/requires 'verify'/);
});

test("labels is a list of names that needs publish: pr", () => {
  const parse = (body: string) => () =>
    new Parser(tokenize(`vcs W { provider: git, mode: worktree, ${body} }`)).parse();

  expect(parse(`publish: pr, labels: ["generated-by-sam"]`)).not.toThrow();
  expect(parse(`publish: pr, labels: "bot"`)).toThrow(/list of names/);
  expect(parse(`publish: pr, labels: []`)).toThrow(/'labels' must contain at least one name/);
  expect(parse(`publish: push, labels: ["bot"]`)).toThrow(/requires 'publish: pr'/);
  expect(parse(`publish: pr, labels: ["${"a".repeat(50)}"]`)).not.toThrow();
  expect(parse(`publish: pr, labels: ["bot", "${"a".repeat(51)}"]`)).toThrow(/up to 50 characters/);
  expect(parse(`publish: pr, labels: ["  "]`)).toThrow(/'labels' names cannot be empty/);
});

test("publish needs a shared vcs that publishes, and one forge for a pull request", () => {
  const parse = (vcs: string, forge = true) => () =>
    new Parser(
      tokenize(`
        vcs Copy { provider: git, mode: worktree, ${vcs} }
        ${forge ? "forge Origin { provider: github }" : ""}
        flow Main(title: string) {
          let pr = publish Copy(title, "body")
          return pr
        }
      `),
    ).parse();

  expect(parse("share: run, publish: pr")).not.toThrow();
  expect(parse("share: run, publish: push", false)).not.toThrow();
  expect(parse("share: run, publish: pr", false)).toThrow(/exactly one forge/);
  expect(parse("share: run")).toThrow(/has no 'publish'/);
  expect(parse("publish: pr")).toThrow(/has no 'share: run'/);
  expect(parse("share: run, publish: pr, verify: [\"true\"], verify_retries: 1")).toThrow(/verify_retries/);
});

test("publish can also write a document, which only a flow uses", () => {
  const parse = (path: string, agent = "") => () =>
    new Parser(
      tokenize(`
        document Report { provider: markdown, path: ${JSON.stringify(path)} }
        ${agent}
        flow Main(title: string) {
          let made = publish Report(title, "body")
          return made
        }
      `),
    ).parse();

  expect(parse("reports/review.md")).not.toThrow();
  for (const bad of ["../review.md", "/review.md", "review.txt"]) expect(parse(bad)).toThrow(/inside the project/);
  expect(parse("review.md", 'agent A { runner: mock, workspace: ".", capabilities: [Report] }')).toThrow(/only 'publish' in a flow/);
});

test("approve on a destination is true or false, and only where the flow publishes", () => {
  const parse = (vcs: string) => () => new Parser(tokenize(`vcs W { provider: git, mode: worktree, ${vcs} }`)).parse();

  expect(parse("share: run, publish: push, approve: true")).not.toThrow();
  expect(parse("share: run, publish: push, approve: 1")).toThrow(/true or false/);
  expect(parse("publish: push, approve: true")).toThrow(/requires 'share: run'/);
});
