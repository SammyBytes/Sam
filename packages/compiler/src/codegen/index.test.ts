import { test, expect } from "bun:test";
import { generateCode, Parser, tokenize } from "@sam-lang/compiler";

test("should generate TypeScript with Zod schemas from a .sb program", () => {
  const code = `
    schema SecurityAudit {
      has_vulnerabilities: boolean,
      risk_level: string
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  expect(output).toContain('import { z } from "zod";');
  expect(output).not.toContain(
    'import { createRuntime } from "@sam-lang/runtime";',
  );
  expect(output).toContain("export const SecurityAuditSchema = z.object({");
  expect(output).toContain("has_vulnerabilities: z.boolean(),");
  expect(output).toContain("risk_level: z.string(),");
  expect(output).toContain(
    "export type SecurityAudit = z.infer<typeof SecurityAuditSchema>;",
  );
});

test("should generate Zod arrays and TypeScript array types for T[] annotations", () => {
  const code = `
    schema Item {
      name: string
    }

    schema Report {
      tags: string[],
      scores: number[][],
      items: Item[],
      flags: boolean[]
    }

    flow Process(tags: string[], matrix: number[][], items: Item[]) {}
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("tags: z.array(z.string()),");
  expect(output).toContain("scores: z.array(z.array(z.number())),");
  expect(output).toContain("items: z.array(ItemSchema),");
  expect(output).toContain("flags: z.array(z.boolean()),");
  expect(output).toContain(
    "export async function Process(tags: string[], matrix: number[][], items: Item[]) {",
  );
});

test("should generate capability registries and agent references", () => {
  const code = `
    vcs Worktree {
      provider: git,
      mode: worktree,
      root: "../worktrees"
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

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("const capabilities = [");
  expect(output).toContain(
    '{ name: "Worktree", kind: "vcs", provider: "git", mode: "worktree", root: "../worktrees" }',
  );
  expect(output).toContain(
    '{ name: "Origin", kind: "forge", provider: "github", auth: "app" }',
  );
  expect(output).toContain(
    'capabilities: ["Worktree","Origin"]',
  );
  expect(output).toContain(
    "createRuntime([",
  );
  expect(output).toContain("undefined, capabilities);");
});

test("should generate verify command lists", () => {
  const code = `
    vcs Worktree {
      provider: git,
      mode: worktree,
      verify: ["bun test", "bun run typecheck"]
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    'verify: ["bun test", "bun run typecheck"]',
  );
});

test("should generate Zod enums and TypeScript enum unions", () => {
  const code = `
    schema Verdict {
      verdict: "code_bug" | "test_wrong",
      fallbacks: "a" | "b"[]
    }

    flow Review(verdict: "pass" | "fail") {}
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain('verdict: z.enum(["code_bug","test_wrong"]),');
  expect(output).toContain('fallbacks: z.array(z.enum(["a","b"])),');
  expect(output).toContain(
    'export async function Review(verdict: "pass" | "fail") {',
  );
});

test("should generate array literals in flow bodies", () => {
  const code = `
    flow Lists() {
      let values = [1, 2, 3]
      let empty = []
      let nested = [[1], [2, 3]]
      return values
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("const values = [1, 2, 3];");
  expect(output).toContain("const empty = [];");
  expect(output).toContain("const nested = [[1], [2, 3]];");
});

test("should generate runtime agent config for an agent declaration", () => {
  const code = `
    agent QuickAuditor {
      runner: opencode,
      workspace: "./src",
      timeout: 30
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  expect(output).not.toContain('import { z } from "zod";');
  expect(output).toContain(
    'import { createRuntime, chunk } from "@sam-lang/runtime";',
  );
  expect(output).toContain("const sam = createRuntime([");
  expect(output).toContain(
    '{ name: "QuickAuditor", runner: "opencode", workspace: "./src", timeout: 30000 }',
  );
  expect(output).not.toContain("Bun.spawn");
});

test("should generate combined TypeScript for schemas and agents", () => {
  const code = `
    schema Report {
      status: string
    }

    agent CodeReviewer {
      runner: opencode,
      workspace: "./src"
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  expect(output).toContain('import { z } from "zod";');
  expect(output).toContain(
    'import { createRuntime, chunk } from "@sam-lang/runtime";',
  );
  expect(output).toContain("export const ReportSchema = z.object({");
  expect(output).toContain("const sam = createRuntime([");
  expect(output).toContain(
    '{ name: "CodeReviewer", runner: "opencode", workspace: "./src" }',
  );
});

test("should return an empty string for an empty program", () => {
  const output = generateCode({ type: "Program", body: [] });
  expect(output).toBe("");
});

test("should generate async function for a complete program with schema, agent and flow", () => {
  const code = `
    schema AuditReport {
      passed: boolean,
      summary: string
    }

    agent SecurityAuditor {
      runner: opencode,
      workspace: "./src"
    }

    agent QuickSummarizer {
      runner: opencode,
      workspace: "./src"
    }

    flow RunSecurityPipeline(target: string) {
      let audit = use SecurityAuditor<AuditReport>(target)
      if (!audit.ok) {
        let fallback = use unsafe QuickSummarizer("fallback summary")
        return fallback
      }
      return audit.value
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  // Imports and base structure
  expect(output).toContain('import { z } from "zod";');
  expect(output).toContain(
    'import { createRuntime, chunk } from "@sam-lang/runtime";',
  );
  expect(output).toContain("export const AuditReportSchema = z.object({");
  expect(output).toContain("const sam = createRuntime([");

  // Flow function signature and body
  expect(output).toContain(
    "export async function RunSecurityPipeline(target: string) {",
  );
  expect(output).toContain(
    '  const audit = await sam.use("SecurityAuditor", target, AuditReportSchema);',
  );
  expect(output).toContain("  if (!audit.ok) {");
  expect(output).toContain(
    '    const fallback = await sam.useUnsafe("QuickSummarizer", "fallback summary");',
  );
  expect(output).toContain("    return fallback;");
  expect(output).toContain("  }");
  expect(output).toContain("  return audit.value;");

  // Order: Schema -> Runtime Initialization -> Flow Function
  expect(output.indexOf("AuditReportSchema")).toBeLessThan(
    output.indexOf("const sam ="),
  );
  expect(output.indexOf("const sam =")).toBeLessThan(
    output.indexOf("export async function RunSecurityPipeline"),
  );
});

test("should generate template literals and chained agent responses", () => {
  const code = `
    schema Draft {
      body: string
    }

    agent Writer {
      runner: mock
      workspace: "."
    }

    agent Reviewer {
      runner: mock
      workspace: "."
    }

    flow main(input: string) {
      let draft = use Writer<Draft>(input)
      if (!draft.ok) {
        return draft
      }
      let review = use unsafe Reviewer(\`Review this: \${draft.value.body}\`)
      if (!review.ok) {
        return review
      }
      return review.value
    }
  `;

  const ast = new Parser(tokenize(code)).parse();
  const output = generateCode(ast);

  expect(output).toContain(
    'const review = await sam.useUnsafe("Reviewer", `Review this: ${typeof (draft.value.body) === "object" && (draft.value.body) !== null ? JSON.stringify(draft.value.body) : (draft.value.body)}`);',
  );
});

test("should omit export keyword for private flows", () => {
  const code = `
    private flow InternalHelper(input: string) {
      return input
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  expect(output).toContain("async function InternalHelper(input: string) {");
  expect(output).not.toContain("export async function InternalHelper");
});
test("should normalize equality operators and generate clean createRuntime([]) when no agents are declared", () => {
  const code = `
    flow CheckStatus(status: string, attempt: number) {
      if (status == "ok") {
        return true
      } else {
        if (attempt != 0) {
          return false
        }
        return true
      }
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  expect(output).toContain(
    'import { createRuntime, chunk } from "@sam-lang/runtime";',
  );
  expect(output).toContain("const sam = createRuntime([]);");
  expect(output).not.toContain('import { z } from "zod";');
  expect(output).toContain('if (status === "ok") {');
  expect(output).toContain("} else {");
  expect(output).toContain("  if (attempt !== 0) {");
});

test("should support inter-flow calls, private flows, forward references, and chained property access", () => {
  const code = `
    flow RunReleaseGate(findings: number, target: string) {
      let severity = EvaluateSeverity(findings, 5)
      if (severity == "critical") {
        return "blocked"
      }

      if (FetchApprovalStatus(target).approved) {
        return "released"
      }

      return "pending"
    }

    private flow EvaluateSeverity(findings: number, maxAllowed: number) {
      if (findings > maxAllowed) {
        return "critical"
      }
      return "clean"
    }

    private flow FetchApprovalStatus(target: string) {
      return target
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  expect(output).toContain(
    "export async function RunReleaseGate(findings: number, target: string) {",
  );
  expect(output).toContain(
    "async function EvaluateSeverity(findings: number, maxAllowed: number) {",
  );
  expect(output).not.toContain("export async function EvaluateSeverity");
  expect(output).toContain(
    "async function FetchApprovalStatus(target: string) {",
  );
  expect(output).not.toContain("export async function FetchApprovalStatus");

  // Forward reference: RunReleaseGate call to flows declared below and injects await
  expect(output).toContain(
    "const severity = (await EvaluateSeverity(findings, 5));",
  );

  // About the regex: it matches both `(await FetchApprovalStatus(target)).approved` and `await FetchApprovalStatus(target).approved`
  expect(output).toMatch(
    /if \(\(await FetchApprovalStatus\(target\)\)\.approved|if \(await FetchApprovalStatus\(target\)\.approved/,
  );
});

test("should throw an error on duplicate flow declarations", () => {
  const code = `
    flow ProcessData(x: string) {
      return x
    }

    private flow ProcessData(y: string) {
      return y
    }
  `;

  expect(() => {
    const ast = new Parser(tokenize(code)).parse();
    generateCode(ast);
  }).toThrow();
});
test("should generate providers array and pass it to createRuntime when providers are declared", () => {
  const code = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
      api_key: env("GROQ_API_KEY")
    }

    agent FastReviewer {
      provider: Groq
      model: "llama-3.3-70b-versatile"
      system_prompt: "Be concise."
      temperature: 0.2
      timeout: 15
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  expect(output).toContain(
    'import { createRuntime, chunk } from "@sam-lang/runtime";',
  );
  expect(output).toContain("const providers = [");
  expect(output).toContain(
    '{ name: "Groq", protocol: "openai-compatible", baseUrl: "https://api.groq.com/openai/v1", apiKey: Bun.env.GROQ_API_KEY ?? "" }',
  );
  expect(output).toContain("const sam = createRuntime([");
  expect(output).toContain(
    '{ name: "FastReviewer", provider: "Groq", model: "llama-3.3-70b-versatile", systemPrompt: "Be concise.", temperature: 0.2, timeout: 15000 }',
  );
  expect(output).toContain("], providers);");
});

test("should resolve env() for provider base_url and agent model/system_prompt", () => {
  const code = `
    provider EnvProvider {
      protocol: "openai-compatible"
      base_url: env("PROVIDER_BASE_URL")
      api_key: env("PROVIDER_API_KEY")
    }

    agent EnvAgent {
      provider: EnvProvider
      model: env("PROVIDER_MODEL")
      system_prompt: env("PROVIDER_SYSTEM_PROMPT")
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  expect(output).toContain('baseUrl: Bun.env.PROVIDER_BASE_URL ?? ""');
  expect(output).toContain('apiKey: Bun.env.PROVIDER_API_KEY ?? ""');
  expect(output).toContain(
    'model: Bun.env.PROVIDER_MODEL ?? "", systemPrompt: Bun.env.PROVIDER_SYSTEM_PROMPT ?? ""',
  );
  expect(output).not.toContain('baseUrl: "PROVIDER_BASE_URL"');
});

test("should generate hybrid program mixing HTTP provider agents and local CLI runner agents", () => {
  const code = `
    schema Finding {
      severity: string
    }

    provider OpenRouter {
      protocol: "openai-compatible"
      base_url: "https://openrouter.ai/api/v1"
    }

    agent CloudClassifier {
      provider: OpenRouter
      model: "anthropic/claude-3.5-sonnet"
    }

    agent LocalFixer {
      runner: opencode
      workspace: "./src"
    }

    flow HybridPipeline(codeSnippet: string) {
      let classification = use CloudClassifier<Finding>(codeSnippet)
      if (!classification.ok) {
        return use unsafe LocalFixer(codeSnippet)
      }
      return classification.value
    }
  `;

  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const ast = parser.parse();
  const output = generateCode(ast);

  expect(output).toContain("export const FindingSchema = z.object({");
  expect(output).toContain("const providers = [");
  expect(output).toContain(
    '{ name: "OpenRouter", protocol: "openai-compatible", baseUrl: "https://openrouter.ai/api/v1" }',
  );
  expect(output).toContain(
    '{ name: "CloudClassifier", provider: "OpenRouter", model: "anthropic/claude-3.5-sonnet" }',
  );
  expect(output).toContain(
    '{ name: "LocalFixer", runner: "opencode", workspace: "./src" }',
  );
  expect(output).toContain("], providers);");
  expect(output).toContain(
    'await sam.use("CloudClassifier", codeSnippet, FindingSchema)',
  );
  expect(output).toContain('await sam.useUnsafe("LocalFixer", codeSnippet)');
});

test("should generate strictSchema, maxTokens, and retries config fields", () => {
  const code = `
    provider Groq {
      protocol: "openai-compatible"
      base_url: "https://api.groq.com/openai/v1"
      strict_schema: true
    }

    agent Reviewer {
      provider: Groq
      model: "openai/gpt-oss-20b"
      temperature: 0
      max_tokens: 2048
      retries: 3
      reasoning_effort: "low"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    '{ name: "Groq", protocol: "openai-compatible", baseUrl: "https://api.groq.com/openai/v1", strictSchema: true }',
  );
  expect(output).toContain(
    '{ name: "Reviewer", provider: "Groq", model: "openai/gpt-oss-20b", temperature: 0, maxTokens: 2048, retries: 3, reasoningEffort: "low" }',
  );
});

test("should omit strictSchema when the provider does not enable it", () => {
  const code = `
    provider Compatible {
      protocol: "openai-compatible"
      base_url: "http://localhost:11434/v1"
    }

    agent Reviewer {
      provider: Compatible
      model: "llama3"
      max_tokens: 256
      retries: 0
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    '{ name: "Compatible", protocol: "openai-compatible", baseUrl: "http://localhost:11434/v1" }',
  );
  expect(output).toContain("maxTokens: 256, retries: 0");
});
test("should generate the maxInputChars config field when max_input_chars is set", () => {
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

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    '{ name: "Reviewer", provider: "Groq", model: "openai/gpt-oss-20b", maxInputChars: 8000 }',
  );
});

test("should generate maxInputChars for a local runner agent", () => {
  const code = `
    agent LocalReviewer {
      runner: opencode
      workspace: "./src"
      max_input_chars: 12000
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    '{ name: "LocalReviewer", runner: "opencode", workspace: "./src", maxInputChars: 12000 }',
  );
});

test("should omit maxInputChars when max_input_chars is not set", () => {
  const code = `
    agent LocalReviewer {
      runner: opencode
      workspace: "./src"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).not.toContain("maxInputChars");
});

test("should generate Claude Code runner options for a local agent", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: "./src",
      model: "sonnet",
      permission_mode: "acceptEdits",
      max_turns: 4,
      fallback_model: "haiku",
      allowed_tools: "Read, Grep",
      disallowed_tools: "Bash",
      max_budget_usd: 2.5,
      bare: true,
      reasoning_effort: "high",
      timeout: 30,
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
  const output = generateCode(ast);

  expect(output).toContain(
    '{ name: "ClaudeReviewer", runner: "claude", workspace: "./src", capabilities: ["Worktree"], model: "sonnet", permissionMode: "acceptEdits", allowWrites: true, allowPaths: "src/**, tests/**", allowedModels: "sonnet, haiku", auth: "api_key", maxTurns: 4, fallbackModel: "haiku", allowedTools: "Read, Grep", disallowedTools: "Bash", maxBudgetUsd: 2.5, bare: true, reasoningEffort: "high", timeout: 30000 }',
  );
});

test("emits an authorized opus agent with API-key auth", () => {
  const code = `
    agent OpusWriter {
      runner: claude,
      workspace: ".",
      model: "opus",
      permission_mode: "acceptEdits",
      bare: true,
      capabilities: [Worktree],
      permissions {
        allowed_models: "opus, sonnet",
        allow_writes: true,
        allow_paths: "src/**",
        auth: "api_key"
      }
    }

    vcs Worktree {
      provider: git,
      mode: worktree
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain('model: "opus"');
  expect(output).toContain('permissionMode: "acceptEdits"');
  expect(output).toContain("allowWrites: true");
  expect(output).toContain('allowPaths: "src/**"');
  expect(output).toContain('auth: "api_key"');
});

test("leaves the default permission mode to the runtime", () => {
  const code = `
    agent ClaudeReviewer {
      runner: claude,
      workspace: ".",
      model: "sonnet"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).not.toContain("permissionMode");
});

test("rejects Claude Code runner options on provider agents", () => {
  for (const property of [
    `permission_mode: "acceptEdits"`,
    `max_turns: 4`,
    `bare: true`,
    `permissions { allow_writes: true }`,
  ]) {
    const code = `
      provider Groq {
        protocol: "openai-compatible",
        base_url: "https://api.groq.com/openai/v1",
        api_key: "test"
      }

      agent Reviewer {
        provider: Groq,
        model: "test-model",
        ${property}
      }
    `;

    expect(() => new Parser(tokenize(code)).parse()).toThrow(
      /only supported by runner 'claude'/,
    );
  }
});

test("does not emit Claude Code runner options for provider agents", () => {
  const code = `
    provider Groq {
      protocol: "openai-compatible",
      base_url: "https://api.groq.com/openai/v1",
      api_key: "test"
    }

    agent Reviewer {
      provider: Groq,
      model: "test-model"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).not.toContain("permissionMode");
  expect(output).not.toContain("maxTurns");
  expect(output).not.toContain("bare");
});

test("should import chunk from runtime and emit synchronous chunk() calls", () => {
  const code = `
    flow SplitDoc(doc: string) {
      let parts = chunk(doc, 2000)
      return parts
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    'import { createRuntime, chunk } from "@sam-lang/runtime";',
  );
  expect(output).toContain("const parts = sam.chunk(doc, 2000);");
  expect(output).not.toContain("await chunk");
});

test("should generate for...of loops when iterating over a variable", () => {
  const code = `
    flow IterateChunks(chunks: string[]) {
      for part in chunks {
        let current = part
      }
      return "done"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("for (const part of chunks) {");
  expect(output).toContain("    const current = part;");
});

test("should generate for...of loops over chunk() and import chunk from runtime", () => {
  const code = `
    flow IterateDoc(doc: string) {
      for part in chunk(doc, 2000) {
        let current = part
      }
      return "done"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    'import { createRuntime, chunk } from "@sam-lang/runtime";',
  );
  expect(output).toContain("for (const part of sam.chunk(doc, 2000)) {");
  expect(output).not.toContain("await chunk");
});

test("should generate break, continue, early return and agent calls inside a for loop", () => {
  const code = `
    schema Finding {
      severity: string
    }

    agent Auditor {
      runner: mock
      workspace: "."
    }

    flow ReviewAll(doc: string) {
      let chunks = chunk(doc, 2000)
      for part in chunks {
        let finding = use Auditor<Finding>(part)
        if (finding.value.severity == "critical") {
          break
        }
        if (finding.value.severity == "low") {
          continue
        }
        if (!finding.ok) {
          return finding
        }
      }
      return "done"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("  for (const part of chunks) {");
  // Agent calls inside the loop are awaited and indented two levels deep.
  expect(output).toContain(
    '    const finding = await sam.use("Auditor", part, FindingSchema);',
  );
  expect(output).toContain("      break;");
  expect(output).toContain("      continue;");
  expect(output).toContain("      return finding;");
  expect(output).toContain("  return \"done\";");
});

test("should collect yielded values from a for-expression into an immutable array", () => {
  const code = `
    schema Summary {
      text: string
    }

    agent Summarizer {
      runner: mock
      workspace: "."
    }

    flow Summarize(items: string[]) {
      let summaries = for item in items {
        let result = use Summarizer<Summary>(item)
        if (!result.ok) {
          return result
        }
        yield result.value
      }
      return summaries
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("const _loop_summaries = await (async () => {");
  expect(output).toContain("const _acc: any[] = [];");
  expect(output).toContain("for (const item of items) {");
  expect(output).toContain("_acc.push(result.value);");
  expect(output).toContain("const summaries = _loop_summaries.value;");
  expect(output).toContain("return summaries;");
});

test("should propagate early returns from a nested for-expression", () => {
  const code = `
    flow Nested() {
      let outer = for a in ["A1", "A2"] {
        let inner = for b in ["B1", "STOP"] {
          if (b == "STOP") {
            return "aborted"
          }
          yield b
        }
        yield inner
      }
      return outer
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    "if (_loop_inner.__samReturn) return { __samReturn: true as const, value: _loop_inner.value };",
  );
  expect(output).toContain("if (_loop_outer.__samReturn) return _loop_outer.value;");
});

test("should generate sam.mapParallel with WorkerOutcome and signal propagation", () => {
  const code = `
    schema ItemOut {
      ok: boolean
    }

    agent WorkerAgent {
      runner: mock
      workspace: "."
    }

    flow ProcessParallel(items: string[]) {
      let out = for item in items with { parallel: 3, ordered: false } {
        if (item == "skip") {
          continue
        }
        if (item == "stop") {
          return "early-stop"
        }
        let res = use WorkerAgent<ItemOut>(item)
        yield res
      }
      return out
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    "const _res_out = await sam.mapParallel(items, { parallel: 3, ordered: false }, async (item, signal) => {",
  );
  expect(output).toContain('return { kind: "continue" };');
  expect(output).toContain('return { kind: "return", value: "early-stop" };');
  expect(output).toContain(
    'const res = await sam.use("WorkerAgent", item, ItemOutSchema, { signal: signal });',
  );
  expect(output).toContain('return { kind: "yield", value: res };');
  expect(output).toContain('if (_res_out.kind === "return") return _res_out.value;');
  expect(output).toContain("const out = _res_out.values;");
});

test("should propagate parent worker signal into nested parallel loops", () => {
  const code = `
    flow NestedParallel(groups: string[][]) {
      for group in groups with { parallel: 2 } {
        let sub = for entry in group with { parallel: 2 } {
          yield entry
        }
      }
      return "ok"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    "await sam.mapParallel(groups, { parallel: 2, ordered: true }, async (group, signal) => {",
  );
  expect(output).toContain(
    "await sam.mapParallel(group, { parallel: 2, ordered: true, signal: signal }, async (entry, signal_2) => {",
  );
});

test("should emit ordered true by default and ordered false when explicitly set", () => {
  const code = `
    flow OrderModes(items: string[]) {
      let defaultOrdered = for item in items with { parallel: 2 } {
        yield item
      }
      let unordered = for item in items with { parallel: 2, ordered: false } {
        yield item
      }
      return unordered
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    "const _res_defaultOrdered = await sam.mapParallel(items, { parallel: 2, ordered: true }, async (item, signal) => {",
  );
  expect(output).toContain(
    "const _res_unordered = await sam.mapParallel(items, { parallel: 2, ordered: false }, async (item, signal_2) => {",
  );
});

test("should support dynamic concurrency expressions in parallel loops", () => {
  const code = `
    flow DynamicPool(items: string[], workers: number) {
      let out = for item in items with { parallel: workers, ordered: true } {
        yield item
      }
      return out
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    "const _res_out = await sam.mapParallel(items, { parallel: workers, ordered: true }, async (item, signal) => {",
  );
});

test("should pass signal to sam.use and sam.useUnsafe inside a parallel worker", () => {
  const code = `
    schema ParsedItem {
      ok: boolean
    }

    agent SafeWorker {
      runner: mock
      workspace: "."
    }

    agent RawWorker {
      runner: mock
      workspace: "."
    }

    flow UseWithSignal(items: string[]) {
      let out = for item in items with { parallel: 2 } {
        let safeRes = use SafeWorker<ParsedItem>(item)
        let rawRes = use unsafe RawWorker(item)
        yield safeRes
      }
      return out
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    'const safeRes = await sam.use("SafeWorker", item, ParsedItemSchema, { signal: signal });',
  );
  expect(output).toContain(
    'const rawRes = await sam.useUnsafe("RawWorker", item, { signal: signal });',
  );
});

test("should propagate signal into nested parallel loops and agent calls inside inner workers", () => {
  const code = `
    schema LeafResult {
      done: boolean
    }

    agent LeafAgent {
      runner: mock
      workspace: "."
    }

    flow DeepParallel(matrix: string[][]) {
      for row in matrix with { parallel: 2, ordered: true } {
        let rowOut = for cell in row with { parallel: 4, ordered: false } {
          let res = use LeafAgent<LeafResult>(cell)
          yield res
        }
      }
      return "done"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    "await sam.mapParallel(matrix, { parallel: 2, ordered: true }, async (row, signal) => {",
  );
  expect(output).toContain(
    "const _res_rowOut = await sam.mapParallel(row, { parallel: 4, ordered: false, signal: signal }, async (cell, signal_2) => {",
  );
  expect(output).toContain(
    'const res = await sam.use("LeafAgent", cell, LeafResultSchema, { signal: signal_2 });',
  );
});
test("should give sibling parallel loops distinct result variables", () => {
  const code = `
    flow SiblingParallel(items: string[]) {
      for first in items with { parallel: 2 } {
        continue
      }
      for second in items with { parallel: 2 } {
        continue
      }
      return "ok"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    "const _res = await sam.mapParallel(items, { parallel: 2, ordered: true }, async (first, signal) => {",
  );
  expect(output).toContain(
    "const _res_2 = await sam.mapParallel(items, { parallel: 2, ordered: true }, async (second, signal_2) => {",
  );
  expect(output.match(/const _res =/g)).toHaveLength(1);
  expect(output.match(/const _res_2 =/g)).toHaveLength(1);
});

test("should route continue to a nested sequential loop inside a worker", () => {
  const code = `
    flow NestedContinue(items: string[]) {
      for group in items with { parallel: 2 } {
        for entry in group {
          if (entry == "skip") {
            continue
          }
        }
      }
      return "ok"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("continue;");
  // Only the implicit end-of-worker outcome should remain.
  expect(output.match(/return \{ kind: "continue" \};/g)).toHaveLength(1);
});

test("should keep yield bound to a nested for-expression inside a worker", () => {
  const code = `
    flow NestedYield(groups: string[][]) {
      let out = for group in groups with { parallel: 2 } {
        let inner = for entry in group {
          yield entry
        }
        yield inner
      }
      return out
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("_acc.push(entry);");
  expect(output).toContain('return { kind: "yield", value: inner };');
  expect(output).not.toContain('return { kind: "yield", value: entry };');
});

test("should generate capabilities for a local runner agent", () => {
  const code = `
    agent LocalReviewer {
      runner: opencode
      workspace: "./src"
      capabilities: [Worktree]
    }

    vcs Worktree {
      provider: git
      mode: worktree
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    '{ name: "LocalReviewer", runner: "opencode", workspace: "./src", capabilities: ["Worktree"] }',
  );
});

test("should generate draft and keep for a vcs capability", () => {
  const code = `
    vcs Review {
      provider: git
      mode: worktree
      publish: pr
      draft: true
      keep: never
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    '{ name: "Review", kind: "vcs", provider: "git", mode: "worktree", publish: "pr", keep: "never", draft: true }',
  );
});

test("should omit capabilities when it is not set", () => {
  const code = `
    agent LocalReviewer {
      runner: opencode
      workspace: "./src"
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).not.toContain("capabilities:");
});

test("emits explicit durations as milliseconds", () => {
  const code = `
    agent Durable {
      runner: mock,
      workspace: ".",
      timeout: 500ms
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("timeout: 500");
  expect(output).not.toContain("timeout: 500000");
});

test("keeps legacy bare seconds as a single conversion", () => {
  const code = `
    agent Legacy {
      runner: mock,
      workspace: ".",
      timeout: 30
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("timeout: 30000");
});

test("emits a check descriptor and awaits it from flows", () => {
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

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    'const check$Tests = {"name":"Tests","command":"bun test","cwd":".","timeoutMs":120000};',
  );
  expect(output).toContain("const run = await runCheck(check$Tests);");
  expect(output).toContain('import { createRuntime, chunk, runCheck } from "@sam-lang/runtime";');
});

test("injects runCheck into the global runtime", () => {
  const code = `
    check Tests {
      run: "bun test",
      cwd: ".",
      timeout: 120s
    }

    flow main() {
      let run = check Tests
      return run.exit_code
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse(), {
    useGlobalRuntime: true,
  });

  expect(output).toContain("runCheck: typeof import(\"@sam-lang/runtime\").runCheck");
  expect(output).toContain("await runCheck(check$Tests)");
});

test("emits a bounded loop with rounds and stop reason", () => {
  const code = `
    flow main() {
      let repair = loop with { max_rounds: 3 } {
        stop "passed", 7
      }

      return repair.stop_reason
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("let _rounds_repair = 0;");
  expect(output).toContain("const _max_repair = (3);");
  expect(output).toContain("for (let _i_repair = 0; _i_repair < _max_repair; _i_repair++) {");
  expect(output).toContain("_rounds_repair = _i_repair + 1;");
  expect(output).toContain(
    'return { __samStop: true as const, reason: "passed", value: 7, rounds: _rounds_repair };',
  );
  expect(output).toContain(
    'return { __samStop: false as const, reason: "max_rounds", value: undefined, rounds: _rounds_repair };',
  );
  expect(output).toContain(
    "const repair = { value: _loop_repair.value, rounds: _loop_repair.rounds, stop_reason: _loop_repair.reason };",
  );
});

test("propagates a return out of a bounded loop", () => {
  const code = `
    flow main() {
      let repair = loop with { max_rounds: 2 } {
        return "done"
      }

      return repair.stop_reason
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain(
    'return { __samReturn: true, value: "done" };',
  );
  expect(output).toContain(
    "if (_loop_repair.__samReturn) return _loop_repair.value;",
  );
});

test("emits a file read through the runtime workspace", () => {
  const code = `
    flow main() {
      return file("spec.md")
    }
  `;

  const output = generateCode(new Parser(tokenize(code)).parse(), {
    sourceDir: "/tmp/project",
  });

  expect(output).toContain('await sam.file("spec.md")');
  expect(output).toContain(
    'const sam = createRuntime([], [], { workspace: "/tmp/project" });',
  );
});

const instrumentedSource = `
  schema Verdict { ok: boolean }
  agent A { runner: mock, model: "m", workspace: ".", timeout: 5 }
  flow main(x: string) {
    let v = use A<Verdict>(x)
    if (v.ok) {
      for item in [x] { let w = use unsafe A(item) }
    }
    return v
  }
`;

test("instrument adds node ids and marks; default output stays unchanged", () => {
  const ast = new Parser(tokenize(instrumentedSource)).parse();
  const plain = generateCode(ast, { useGlobalRuntime: true });
  const traced = generateCode(ast, { useGlobalRuntime: true, instrument: true });

  expect(plain).not.toContain("sam.mark");
  expect(plain).not.toContain("node:");
  expect(traced).toContain('sam.use("A", x, VerdictSchema, { node: "main:5:13" })');
  expect(traced).toContain('sam.mark("main:6:5", "then");');
  expect(traced).toContain('sam.mark("main:6:5", "else");');
  expect(traced).toContain('sam.mark("main:7:7", "enter");');
  expect(traced).toContain('sam.mark("main:7:7", "iteration");');
  expect(traced).toContain('sam.mark("main:7:7", "exit");');
  expect(traced).toContain("} finally {");
});

test("reads a field of an awaited result, not of the promise", () => {
  const code = `
    check Tests { run: "true" cwd: "." timeout: 30s }
    flow Main() {
      if (check Tests.ok) {
        return "green"
      }
      return !check Tests.ok
    }
  `;
  const output = generateCode(new Parser(tokenize(code)).parse());

  expect(output).toContain("if ((await runCheck(check$Tests)).ok)");
  expect(output).toContain("!(await runCheck(check$Tests)).ok");
});
