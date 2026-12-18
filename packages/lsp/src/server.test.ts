import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { formatSource } from "@sam-lang/formatter";
import type {
  CompletionList,
  DocumentSymbol,
  Hover,
  JsonRpcErrorResponse,
  JsonRpcOutgoing,
  Location,
  LspDiagnostic,
  PrepareRenameResult,
  PublishDiagnosticsParams,
  TextEdit,
  WorkspaceEdit,
} from "./protocol";
import { LanguageServer } from "./server";

const cleanups: string[] = [];

afterEach(async () => {
  await Promise.all(
    cleanups.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

async function sandbox(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "sam-lsp-"));
  cleanups.push(directory);
  return directory;
}

function createHarness() {
  const sent: JsonRpcOutgoing[] = [];
  const logs: string[] = [];
  const server = new LanguageServer({
    send: (message) => sent.push(message),
    log: (message) => logs.push(message),
  });
  return { server, sent, logs };
}

async function request(
  server: LanguageServer,
  sent: JsonRpcOutgoing[],
  id: number | string,
  method: string,
  params?: unknown,
): Promise<JsonRpcOutgoing> {
  const start = sent.length;
  await server.handleMessage({
    jsonrpc: "2.0",
    id,
    method,
    ...(params === undefined ? {} : { params }),
  });
  const response = sent
    .slice(start)
    .find((message) => "id" in message && message.id === id);
  if (!response) throw new Error(`No response for ${method}`);
  return response;
}

function resultOf<T>(message: JsonRpcOutgoing): T {
  if (!("result" in message)) throw new Error("Expected a result response");
  return message.result as T;
}

function errorOf(message: JsonRpcOutgoing): JsonRpcErrorResponse["error"] {
  if (!("error" in message)) throw new Error("Expected an error response");
  return message.error;
}

async function notify(
  server: LanguageServer,
  method: string,
  params?: unknown,
): Promise<void> {
  await server.handleMessage({
    jsonrpc: "2.0",
    method,
    ...(params === undefined ? {} : { params }),
  });
}

async function open(
  server: LanguageServer,
  uri: string,
  text: string,
  version = 1,
): Promise<void> {
  await notify(server, "textDocument/didOpen", {
    textDocument: { uri, languageId: "sam", version, text },
  });
}

function lastPublish(
  sent: JsonRpcOutgoing[],
  uri?: string,
): PublishDiagnosticsParams {
  for (let index = sent.length - 1; index >= 0; index -= 1) {
    const message = sent[index];
    if (
      message &&
      "method" in message &&
      message.method === "textDocument/publishDiagnostics"
    ) {
      const params = message.params as PublishDiagnosticsParams;
      if (uri === undefined || params.uri === uri) return params;
    }
  }
  throw new Error("Expected publishDiagnostics");
}

function publishesFor(
  sent: JsonRpcOutgoing[],
  uri: string,
): PublishDiagnosticsParams[] {
  return sent.flatMap((message) => {
    if (
      !("method" in message) ||
      message.method !== "textDocument/publishDiagnostics"
    ) {
      return [];
    }
    const params = message.params as PublishDiagnosticsParams;
    return params.uri === uri ? [params] : [];
  });
}

const literalSecret = [
  "provider Main {",
  '  protocol: "openai-compatible",',
  '  base_url: "https://example.test",',
  '  api_key: "sk-live-secret",',
  "  strict_schema: true",
  "}",
  "",
  "agent Reviewer {",
  "  provider: Main,",
  '  model: "gpt-test"',
  "}",
  "",
].join("\n");

const symbolsSource = [
  "schema Reply {",
  "  message: string",
  "}",
  "",
  "provider Main {",
  '  protocol: "openai-compatible",',
  '  base_url: "https://example.test",',
  '  api_key: env("MAIN_API_KEY"),',
  "  strict_schema: true",
  "}",
  "",
  "agent Assistant {",
  "  provider: Main,",
  '  model: env("MODEL")',
  "}",
  "",
  "private flow helper(x: string, items: string[]) {",
  "  return x",
  "}",
  "",
  "check Tests {",
  '  run: "bun test",',
  '  cwd: ".",',
  "  timeout: 30s",
  "}",
  "",
  "vcs Worktree {",
  "  provider: git,",
  "  mode: worktree",
  "}",
  "",
].join("\n");

describe("LanguageServer lifecycle and protocol", () => {
  test("initialize advertises full-sync and tooling capabilities", async () => {
    const { server, sent } = createHarness();

    const response = await request(server, sent, 1, "initialize", {
      processId: null,
      rootUri: null,
      capabilities: {},
    });

    expect(resultOf(response)).toEqual({
      capabilities: {
        positionEncoding: "utf-16",
        textDocumentSync: 1,
        documentSymbolProvider: true,
        hoverProvider: true,
        documentFormattingProvider: true,
        definitionProvider: true,
        referencesProvider: true,
        renameProvider: { prepareProvider: true },
        completionProvider: {
          triggerCharacters: [":", "[", '"', "<"],
          resolveProvider: false,
        },
      },
      serverInfo: { name: "sam-lsp" },
    });
  });

  test("shutdown, exit and post-shutdown requests follow LSP", async () => {
    const { server, sent } = createHarness();

    await request(server, sent, 1, "initialize");
    const shutdown = await request(server, sent, 2, "shutdown");
    expect(resultOf(shutdown)).toBeNull();
    expect(server.shutdownReceived).toBe(true);

    const afterShutdown = await request(server, sent, 3, "initialize");
    expect(errorOf(afterShutdown)).toMatchObject({
      code: -32600,
      message: "Server is shutting down",
    });

    // Notifications after shutdown are ignored except exit.
    await notify(server, "initialized");
    await notify(server, "exit");
    expect(server.isExited).toBe(true);
    expect(server.exitCode).toBe(0);

    const countAfterExit = sent.length;
    await server.handleMessage({
      jsonrpc: "2.0",
      id: 4,
      method: "initialize",
    });
    expect(sent).toHaveLength(countAfterExit);
  });

  test("logs notification errors, ignores unknown notifications and rejects bad positions", async () => {
    const { server, sent, logs } = createHarness();

    await notify(server, "textDocument/didOpen", {});
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("Error handling textDocument/didOpen");

    const before = sent.length;
    await notify(server, "workspace/didChangeConfiguration", {});
    await notify(server, "textDocument/didSave", {});
    await notify(server, "$/cancelRequest", { id: 1 });
    expect(sent).toHaveLength(before);

    const badPosition = await request(
      server,
      sent,
      1,
      "textDocument/hover",
      {
        textDocument: { uri: "file:///tmp/none.sb" },
        position: { line: -1, character: 0 },
      },
    );
    expect(errorOf(badPosition).code).toBe(-32602);
  });

  test("exit without shutdown uses exit code 1", async () => {
    const { server } = createHarness();
    await notify(server, "exit");
    expect(server.isExited).toBe(true);
    expect(server.exitCode).toBe(1);
  });

  test("unknown methods and invalid messages produce JSON-RPC errors", async () => {
    const { server, sent } = createHarness();

    const unknown = await request(server, sent, 1, "textDocument/codeAction");
    expect(errorOf(unknown)).toEqual({
      code: -32601,
      message: "Method not found: textDocument/codeAction",
    });

    const badParams = await request(
      server,
      sent,
      2,
      "textDocument/documentSymbol",
      {},
    );
    expect(errorOf(badParams).code).toBe(-32602);

    await server.handleMessage({ jsonrpc: "2.0", method: 5 });
    expect(sent[sent.length - 1]).toMatchObject({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600 },
    });

    await server.handleMessage({ jsonrpc: "1.0", id: "bad", method: "x" });
    expect(sent[sent.length - 1]).toMatchObject({
      id: "bad",
      error: { code: -32600 },
    });

    // Client responses to server-initiated requests are ignored.
    const before = sent.length;
    await server.handleMessage({ jsonrpc: "2.0", id: 9, result: null });
    expect(sent).toHaveLength(before);
  });

  test("rejects malformed params for every document request", async () => {
    const { server, sent } = createHarness();
    const methods = [
      "textDocument/documentSymbol",
      "textDocument/hover",
      "textDocument/definition",
      "textDocument/references",
      "textDocument/rename",
      "textDocument/prepareRename",
      "textDocument/completion",
      "textDocument/formatting",
    ];

    for (const [index, method] of methods.entries()) {
      const response = await request(server, sent, index + 1, method, {});
      expect(errorOf(response).code).toBe(-32602);
    }

    const fractional = await request(
      server,
      sent,
      100,
      "textDocument/hover",
      {
        textDocument: { uri: "file:///tmp/none.sb" },
        position: { line: 0, character: 1.5 },
      },
    );
    expect(errorOf(fractional).code).toBe(-32602);
  });
});

describe("LanguageServer diagnostics", () => {
  test("publishes analyzer diagnostics with spans, severities and help", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-main.sb";

    await open(server, uri, literalSecret);

    const params = lastPublish(sent, uri);
    expect(params.version).toBe(1);
    expect(params.diagnostics).toHaveLength(2);

    const [secret, model] = params.diagnostics as [
      LspDiagnostic,
      LspDiagnostic,
    ];
    expect(secret).toMatchObject({
      code: "lint/literal-secret",
      severity: 1,
      source: "sam",
      range: {
        start: { line: 3, character: 2 },
        end: { line: 3, character: 27 },
      },
      message:
        "Provider 'Main' stores its API key as a literal string.\nReference an environment variable, for example api_key: env(\"ANTHROPIC_API_KEY\").",
    });
    expect(model).toMatchObject({
      code: "lint/hardcoded-model",
      severity: 2,
      source: "sam",
      range: { start: { line: 9, character: 2 } },
      message:
        "Agent 'Reviewer' hardcodes the model 'gpt-test'.\nUse an environment variable or a provider so the model can change per environment.",
    });
  });

  test("syntax and semantic errors become one diagnostic and skip lint rules", async () => {
    const { server, sent } = createHarness();

    const syntaxUri = "file:///tmp/sam-lsp-syntax.sb";
    await open(server, syntaxUri, "agent {");
    const syntax = lastPublish(sent, syntaxUri);
    expect(syntax.diagnostics).toHaveLength(1);
    expect(syntax.diagnostics[0]).toMatchObject({
      code: "syntax",
      severity: 1,
      source: "sam",
    });

    const semanticUri = "file:///tmp/sam-lsp-semantic.sb";
    const semanticSource = [
      "provider Main {",
      '  protocol: "openai-compatible",',
      '  base_url: "https://example.test",',
      '  api_key: "sk-live-secret",',
      "  strict_schema: true",
      "}",
      "",
      "agent Reviewer {",
      "  provider: Missing,",
      '  model: "gpt-test"',
      "}",
      "",
    ].join("\n");
    await open(server, semanticUri, semanticSource);
    const semantic = lastPublish(sent, semanticUri);
    expect(semantic.diagnostics).toHaveLength(1);
    expect(semantic.diagnostics[0]).toMatchObject({
      code: "semantic",
      severity: 1,
      source: "sam",
      range: {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 0 },
      },
    });
    expect(semantic.diagnostics[0]?.message).toContain(
      "undeclared provider 'Missing'",
    );
  });

  test("uses sam.toml from the document directory for rules", async () => {
    const { server, sent } = createHarness();
    const directory = await sandbox();
    await writeFile(
      join(directory, "sam.toml"),
      [
        "[check.rules]",
        '"lint/literal-secret" = "off"',
        '"lint/hardcoded-model" = "hint"',
        "",
      ].join("\n"),
      "utf8",
    );
    const uri = pathToFileURL(join(directory, "main.sb")).toString();

    await open(server, uri, literalSecret);

    const params = lastPublish(sent, uri);
    expect(params.diagnostics).toHaveLength(1);
    expect(params.diagnostics[0]).toMatchObject({
      code: "lint/hardcoded-model",
      severity: 4,
    });
  });

  test("applies inline suppressions", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-suppressed.sb";
    const suppressed = literalSecret
      .replace(
        '  api_key: "sk-live-secret",',
        '  api_key: "sk-live-secret", @ignore(lint/literal-secret)',
      )
      .replace(
        '  model: "gpt-test"',
        '  @ignore(lint/hardcoded-model)\n  model: "gpt-test"',
      );

    await open(server, uri, suppressed);

    expect(lastPublish(sent, uri).diagnostics).toEqual([]);
  });

  test("reports invalid config and analyzes non-file URIs with defaults", async () => {
    const { server, sent } = createHarness();
    const directory = await sandbox();
    await writeFile(
      join(directory, "sam.toml"),
      '[check.rules]\n"lint/literal-secret" = "loud"\n',
      "utf8",
    );
    const fileUri = pathToFileURL(join(directory, "main.sb")).toString();

    await open(server, fileUri, literalSecret);
    const invalid = lastPublish(sent, fileUri);
    expect(invalid.diagnostics).toHaveLength(1);
    expect(invalid.diagnostics[0]).toMatchObject({
      code: "config/invalid",
      severity: 1,
      source: "sam",
      range: {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 0 },
      },
    });
    expect(invalid.diagnostics[0]?.message).toContain("Invalid config");

    const untitled = "untitled:Untitled-1";
    await open(server, untitled, literalSecret);
    expect(lastPublish(sent, untitled).diagnostics).toHaveLength(2);
  });

  test("didChange replaces the document and didClose clears diagnostics", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-change.sb";

    await open(server, uri, "agent {", 1);
    expect(lastPublish(sent, uri).diagnostics.map((d) => d.code)).toEqual([
      "syntax",
    ]);

    await notify(server, "textDocument/didChange", {
      textDocument: { uri, version: 2 },
      contentChanges: [{ text: literalSecret }],
    });
    const changed = lastPublish(sent, uri);
    expect(changed.version).toBe(2);
    expect(changed.diagnostics).toHaveLength(2);

    await notify(server, "textDocument/didClose", {
      textDocument: { uri },
    });
    const closed = lastPublish(sent, uri);
    expect(closed.diagnostics).toEqual([]);
    expect(closed).not.toHaveProperty("version");

    const symbols = await request(
      server,
      sent,
      3,
      "textDocument/documentSymbol",
      { textDocument: { uri } },
    );
    expect(resultOf(symbols)).toEqual([]);
  });

  test("does not publish stale diagnostics from overlapping analyses", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-race.sb";

    const first = server.handleMessage({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: {
        textDocument: {
          uri,
          version: 1,
          text: "agent {",
        },
      },
    });
    const second = server.handleMessage({
      jsonrpc: "2.0",
      method: "textDocument/didChange",
      params: {
        textDocument: { uri, version: 2 },
        contentChanges: [{ text: "schema Empty {}" }],
      },
    });
    await Promise.all([first, second]);

    const publishes = publishesFor(sent, uri);
    expect(publishes).toHaveLength(1);
    expect(publishes[0]?.version).toBe(2);
    expect(publishes[0]?.diagnostics).toEqual([]);
  });

  test("applies the last full-content change and preserves its version", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-multi-change.sb";

    await open(server, uri, "schema First { text: string }\n", 1);
    await notify(server, "textDocument/didChange", {
      textDocument: { uri, version: 2 },
      contentChanges: [
        { text: "agent {" },
        { text: "schema Second { text: string }\n" },
      ],
    });

    expect(lastPublish(sent, uri).version).toBe(2);
    expect(lastPublish(sent, uri).diagnostics).toEqual([]);

    const symbols = await request(
      server,
      sent,
      1,
      "textDocument/documentSymbol",
      { textDocument: { uri } },
    );
    const result = resultOf<DocumentSymbol[]>(symbols);
    expect(result.map((symbol) => symbol.name)).toEqual(["Second"]);
  });

  test("logs malformed didChange and ignores it for unknown documents", async () => {
    const { server, sent, logs } = createHarness();

    await notify(server, "textDocument/didChange", {});
    expect(logs.some((line) => line.includes("didChange"))).toBe(true);

    await notify(server, "textDocument/didChange", {
      textDocument: { uri: "file:///tmp/sam-lsp-empty-changes.sb" },
      contentChanges: [],
    });
    expect(
      logs.some((line) => line.includes("Missing textDocument.contentChanges")),
    ).toBe(true);

    const unknownUri = "file:///tmp/sam-lsp-never-open.sb";
    const before = sent.length;
    await notify(server, "textDocument/didChange", {
      textDocument: { uri: unknownUri, version: 1 },
      contentChanges: [{ text: "schema Ghost { text: string }\n" }],
    });
    expect(sent).toHaveLength(before);
  });

  test("clears diagnostics for an unknown document on didClose", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-close-unknown.sb";

    await notify(server, "textDocument/didClose", {
      textDocument: { uri },
    });

    expect(lastPublish(sent, uri)).toEqual({ uri, diagnostics: [] });
  });

  test("keeps UTF-16 ranges for diagnostics after an astral character", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-utf16-diagnostics.sb";
    const source = [
      "provider Main {",
      '  protocol: "openai-compatible",',
      '  base_url: env("MAIN_BASE_URL")',
      "}",
      "",
      "agent A {",
      '  provider: Main, system_prompt: "🤖", model: "gpt-test"',
      "}",
      "",
    ].join("\n");
    const line = source.split("\n")[6]!;

    await open(server, uri, source);

    const [diagnostic] = lastPublish(sent, uri).diagnostics as [LspDiagnostic];
    expect(diagnostic.code).toBe("lint/hardcoded-model");
    // `🤖` is two UTF-16 code units, so the model span starts after it.
    expect(line.indexOf("🤖")).toBeGreaterThan(0);
    expect(diagnostic.range.start.character).toBe(line.indexOf("model"));
    expect(diagnostic.range.end.character).toBe(
      line.indexOf("model") + 'model: "gpt-test"'.length,
    );
  });
});

describe("LanguageServer documentSymbol", () => {
  test("returns declarations with fields, properties and exact ranges", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-symbols.sb";
    await open(server, uri, symbolsSource);

    const response = await request(
      server,
      sent,
      1,
      "textDocument/documentSymbol",
      { textDocument: { uri } },
    );
    const symbols = resultOf<DocumentSymbol[]>(response);

    expect(symbols.map((symbol) => [symbol.name, symbol.detail, symbol.kind])).toEqual([
      ["Reply", "schema", 23],
      ["Main", "provider", 19],
      ["Assistant", "agent", 5],
      ["helper", "private flow", 12],
      ["Tests", "check", 12],
      ["Worktree", "vcs", 19],
    ]);

    const schema = symbols[0];
    expect(schema).toEqual({
      name: "Reply",
      detail: "schema",
      kind: 23,
      range: {
        start: { line: 0, character: 0 },
        end: { line: 2, character: 1 },
      },
      selectionRange: {
        start: { line: 0, character: 7 },
        end: { line: 0, character: 12 },
      },
      children: [
        {
          name: "message",
          detail: "string",
          kind: 8,
          range: {
            start: { line: 1, character: 2 },
            end: { line: 1, character: 17 },
          },
          selectionRange: {
            start: { line: 1, character: 2 },
            end: { line: 1, character: 17 },
          },
        },
      ],
    });

    const provider = symbols[1];
    expect(provider).toMatchObject({
      name: "Main",
      detail: "provider",
      kind: 19,
      range: {
        start: { line: 4, character: 0 },
        end: { line: 9, character: 1 },
      },
      selectionRange: {
        start: { line: 4, character: 9 },
        end: { line: 4, character: 13 },
      },
    });
    expect(
      provider?.children?.map((child) => [
        child.name,
        child.detail,
        child.kind,
        child.range.start.line,
        child.range.start.character,
      ]),
    ).toEqual([
      ["protocol", '"openai-compatible"', 7, 5, 2],
      ["base_url", '"https://example.test"', 7, 6, 2],
      ["api_key", 'env("MAIN_API_KEY")', 7, 7, 2],
      ["strict_schema", "true", 7, 8, 2],
    ]);

    const agent = symbols[2];
    expect(agent).toMatchObject({
      name: "Assistant",
      detail: "agent",
      kind: 5,
      range: {
        start: { line: 11, character: 0 },
        end: { line: 14, character: 1 },
      },
      selectionRange: {
        start: { line: 11, character: 6 },
        end: { line: 11, character: 15 },
      },
    });
    expect(
      agent?.children?.map((child) => [child.name, child.detail, child.kind]),
    ).toEqual([
      ["provider", "Main", 7],
      ["model", 'env("MODEL")', 7],
    ]);

    const flow = symbols[3];
    expect(flow).toMatchObject({
      name: "helper",
      detail: "private flow",
      kind: 12,
      range: {
        start: { line: 16, character: 0 },
        end: { line: 18, character: 1 },
      },
      selectionRange: {
        start: { line: 16, character: 13 },
        end: { line: 16, character: 19 },
      },
    });
    expect(flow).not.toHaveProperty("children");

    const check = symbols[4];
    expect(check).toMatchObject({
      name: "Tests",
      detail: "check",
      kind: 12,
      range: {
        start: { line: 20, character: 0 },
        end: { line: 24, character: 1 },
      },
      selectionRange: {
        start: { line: 20, character: 6 },
        end: { line: 20, character: 11 },
      },
    });
    expect(check).not.toHaveProperty("children");

    const capability = symbols[5];
    expect(capability).toMatchObject({
      name: "Worktree",
      detail: "vcs",
      kind: 19,
      range: {
        start: { line: 26, character: 0 },
        end: { line: 29, character: 1 },
      },
      selectionRange: {
        start: { line: 26, character: 4 },
        end: { line: 26, character: 12 },
      },
    });
    expect(
      capability?.children?.map((child) => [
        child.name,
        child.detail,
        child.kind,
        child.range.start.line,
      ]),
    ).toEqual([
      ["provider", "git", 7, 27],
      ["mode", "worktree", 7, 28],
    ]);
  });

  test("works on semantically invalid sources via parseOnly", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-partial.sb";
    await open(server, uri, "schema Bad { value: Missing }");

    const response = await request(
      server,
      sent,
      1,
      "textDocument/documentSymbol",
      { textDocument: { uri } },
    );
    expect(resultOf<DocumentSymbol[]>(response)).toHaveLength(1);
  });

  test("returns empty for syntax errors and unknown documents", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-broken.sb";
    await open(server, uri, "schema Bad {");

    const broken = await request(
      server,
      sent,
      1,
      "textDocument/documentSymbol",
      { textDocument: { uri } },
    );
    expect(resultOf(broken)).toEqual([]);

    const unknown = await request(
      server,
      sent,
      2,
      "textDocument/documentSymbol",
      { textDocument: { uri: "file:///tmp/unknown.sb" } },
    );
    expect(resultOf(unknown)).toEqual([]);
  });
});

describe("LanguageServer hover", () => {
  test("describes each declaration kind at its name", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-hover.sb";
    await open(server, uri, symbolsSource);

    const cases: Array<{
      line: number;
      character: number;
      value: string;
      range: Hover["range"];
    }> = [
      {
        line: 0,
        character: 8,
        value: "**schema** `Reply`\n\nFields:\n- `message: string`",
        range: {
          start: { line: 0, character: 7 },
          end: { line: 0, character: 12 },
        },
      },
      {
        line: 4,
        character: 10,
        value:
          "**provider** `Main`\n\nProperties:\n- `protocol: \"openai-compatible\"`\n- `base_url: \"https://example.test\"`\n- `api_key: env(\"MAIN_API_KEY\")`\n- `strict_schema: true`",
        range: {
          start: { line: 4, character: 9 },
          end: { line: 4, character: 13 },
        },
      },
      {
        line: 11,
        character: 8,
        value:
          "**agent** `Assistant`\n\nProperties:\n- `provider: Main`\n- `model: env(\"MODEL\")`",
        range: {
          start: { line: 11, character: 6 },
          end: { line: 11, character: 15 },
        },
      },
      {
        line: 16,
        character: 14,
        value:
          "**private flow** `helper`\n\nParameters:\n- `x: string`\n- `items: string[]`",
        range: {
          start: { line: 16, character: 13 },
          end: { line: 16, character: 19 },
        },
      },
      {
        line: 20,
        character: 7,
        value:
          '**check** `Tests`\n\nProperties:\n- `run: "bun test"`\n- `cwd: "."`\n- `timeout: 30000ms`',
        range: {
          start: { line: 20, character: 6 },
          end: { line: 20, character: 11 },
        },
      },
      {
        line: 26,
        character: 5,
        value:
          "**vcs** `Worktree`\n\nProperties:\n- `provider: git`\n- `mode: worktree`",
        range: {
          start: { line: 26, character: 4 },
          end: { line: 26, character: 12 },
        },
      },
    ];

    for (const [index, item] of cases.entries()) {
      const response = await request(
        server,
        sent,
        100 + index,
        "textDocument/hover",
        {
          textDocument: { uri },
          position: { line: item.line, character: item.character },
        },
      );
      expect(resultOf<Hover | null>(response)).toEqual({
        contents: { kind: "markdown", value: item.value },
        range: item.range,
      });
    }
  });

  test("handles empty declarations, public flows, durations and capability lists", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-hover-empty.sb";
    const source = [
      "schema Empty {",
      "}",
      "",
      "agent Local {",
      "  runner: mock,",
      '  workspace: ".",',
      "  timeout: 30s,",
      "  capabilities: [Worktree]",
      "}",
      "",
      "flow main() {",
      "  return 1",
      "}",
      "",
      "vcs Worktree {",
      "  provider: git,",
      "  mode: worktree",
      "}",
      "",
    ].join("\n");
    await open(server, uri, source);

    const cases: Array<[number, number, string]> = [
      [0, 8, "**schema** `Empty`\n\nNo fields."],
      [
        3,
        7,
        '**agent** `Local`\n\nProperties:\n- `runner: mock`\n- `workspace: "."`\n- `timeout: 30000ms`\n- `capabilities: [Worktree]`',
      ],
      [10, 6, "**flow** `main`\n\nNo parameters."],
    ];

    for (const [index, [line, character, value]] of cases.entries()) {
      const response = await request(
        server,
        sent,
        200 + index,
        "textDocument/hover",
        {
          textDocument: { uri },
          position: { line, character },
        },
      );
      expect(resultOf<Hover>(response).contents).toEqual({
        kind: "markdown",
        value,
      });
    }
  });

  test("returns null outside declaration names and for invalid documents", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-hover-miss.sb";
    await open(server, uri, symbolsSource);

    for (const position of [
      { line: 1, character: 5 }, // property name, not declaration name
      { line: 0, character: 12 }, // end of `Reply` is exclusive
      { line: 100, character: 0 },
    ]) {
      const response = await request(
        server,
        sent,
        1,
        "textDocument/hover",
        { textDocument: { uri }, position },
      );
      expect(resultOf(response)).toBeNull();
    }

    const partialUri = "file:///tmp/sam-lsp-hover-partial.sb";
    await open(server, partialUri, "schema Bad { value: Missing }");
    const partial = await request(
      server,
      sent,
      2,
      "textDocument/hover",
      {
        textDocument: { uri: partialUri },
        position: { line: 0, character: 8 },
      },
    );
    expect(resultOf<Hover>(partial)).toEqual({
      contents: {
        kind: "markdown",
        value: "**schema** `Bad`\n\nFields:\n- `value: Missing`",
      },
      range: {
        start: { line: 0, character: 7 },
        end: { line: 0, character: 10 },
      },
    });

    const brokenUri = "file:///tmp/sam-lsp-hover-broken.sb";
    await open(server, brokenUri, "schema Bad {");
    const broken = await request(
      server,
      sent,
      3,
      "textDocument/hover",
      {
        textDocument: { uri: brokenUri },
        position: { line: 0, character: 8 },
      },
    );
    expect(resultOf(broken)).toBeNull();

    const unknown = await request(
      server,
      sent,
      4,
      "textDocument/hover",
      {
        textDocument: { uri: "file:///tmp/missing.sb" },
        position: { line: 0, character: 0 },
      },
    );
    expect(resultOf(unknown)).toBeNull();
  });
});

describe("LanguageServer formatting", () => {
  const canonical = [
    'edition "2026"',
    "",
    "schema Reply {",
    "  message: string",
    "}",
    "",
    "agent Assistant {",
    "  runner: mock,",
    '  workspace: "."',
    "}",
    "",
    "flow main(prompt: string) {",
    "  let result = use Assistant<Reply>(prompt)",
    "",
    "  if (!result.ok) {",
    "    return result",
    "  }",
    "",
    "  return result.value.message",
    "}",
    "",
  ].join("\n");

  const messy = canonical
    .replace('edition "2026"', 'edition     "2026"')
    .replace("  let result", "      let result")
    .replace("  return result.ok", "  return result.ok");

  test("returns a full-document edit using formatSource", async () => {
    expect(formatSource(canonical)).toBe(canonical);
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-format.sb";
    await open(server, uri, messy);

    const response = await request(
      server,
      sent,
      1,
      "textDocument/formatting",
      {
        textDocument: { uri },
        options: { tabSize: 8, insertSpaces: false },
      },
    );
    const lines = messy.split("\n");
    expect(resultOf<TextEdit[]>(response)).toEqual([
      {
        range: {
          start: { line: 0, character: 0 },
          end: { line: lines.length - 1, character: 0 },
        },
        newText: canonical,
      },
    ]);
  });

  test("returns an empty edit list when already formatted", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-formatted.sb";
    await open(server, uri, canonical);

    const response = await request(
      server,
      sent,
      1,
      "textDocument/formatting",
      { textDocument: { uri }, options: {} },
    );
    expect(resultOf(response)).toEqual([]);
  });

  test("returns an empty edit list for an empty document", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-empty.sb";
    await open(server, uri, "");

    const response = await request(
      server,
      sent,
      1,
      "textDocument/formatting",
      { textDocument: { uri }, options: {} },
    );
    expect(resultOf(response)).toEqual([]);
  });

  test("covers the whole CRLF document without counting carriage returns", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-format-crlf.sb";
    await open(server, uri, "schema S{\r\n  text: string\r\n}");

    const response = await request(
      server,
      sent,
      1,
      "textDocument/formatting",
      { textDocument: { uri }, options: {} },
    );
    expect(resultOf<TextEdit[]>(response)).toEqual([
      {
        range: {
          start: { line: 0, character: 0 },
          end: { line: 2, character: 1 },
        },
        newText: "schema S {\n  text: string\n}\n",
      },
    ]);
  });

  test("formats semantic errors and returns null for syntax errors", async () => {
    const { server, sent } = createHarness();

    const syntaxUri = "file:///tmp/sam-lsp-format-syntax.sb";
    await open(server, syntaxUri, "agent {");
    const syntax = await request(
      server,
      sent,
      1,
      "textDocument/formatting",
      { textDocument: { uri: syntaxUri } },
    );
    expect(resultOf(syntax)).toBeNull();

    const semanticSource = "schema Reply { message: Missing }";
    const semanticUri = "file:///tmp/sam-lsp-format-semantic.sb";
    await open(server, semanticUri, semanticSource);
    const semantic = await request(
      server,
      sent,
      2,
      "textDocument/formatting",
      { textDocument: { uri: semanticUri } },
    );
    expect(resultOf<TextEdit[]>(semantic)).toEqual([
      {
        range: {
          start: { line: 0, character: 0 },
          end: { line: 0, character: semanticSource.length },
        },
        newText: "schema Reply {\n  message: Missing\n}\n",
      },
    ]);

    const unknown = await request(
      server,
      sent,
      3,
      "textDocument/formatting",
      { textDocument: { uri: "file:///tmp/none.sb" } },
    );
    expect(resultOf(unknown)).toBeNull();
  });
});

describe("LanguageServer completion", () => {
  test("returns contextual items with a replacement range", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-completion.sb";
    await open(
      server,
      uri,
      [
        "agent Reviewer {",
        "  runner: mock,",
        "  capabilities: []",
        "}",
        "",
        "vcs Worktree {",
        "  provider: git",
        "}",
        "",
      ].join("\n"),
    );

    const response = await request(
      server,
      sent,
      1,
      "textDocument/completion",
      {
        textDocument: { uri },
        position: { line: 2, character: 17 },
      },
    );
    const list = resultOf<CompletionList>(response);

    expect(list.isIncomplete).toBe(false);
    expect(list.items.map((item) => item.label)).toEqual(["Worktree"]);
    expect(list.items[0]?.textEdit).toEqual({
      range: {
        start: { line: 2, character: 17 },
        end: { line: 2, character: 17 },
      },
      newText: "Worktree",
    });
  });

  test("returns an empty list for unknown documents", async () => {
    const { server, sent } = createHarness();

    const response = await request(
      server,
      sent,
      1,
      "textDocument/completion",
      {
        textDocument: { uri: "file:///tmp/missing-completion.sb" },
        position: { line: 0, character: 0 },
      },
    );

    expect(resultOf(response)).toEqual({ isIncomplete: false, items: [] });
  });

  test("uses UTF-16 replacement ranges after an astral character", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-completion-utf16.sb";
    const source = [
      "agent A {",
      '  system_prompt: "🤖", cap',
      "}",
      "",
    ].join("\n");
    const line = source.split("\n")[1]!;

    await open(server, uri, source);

    const response = await request(
      server,
      sent,
      1,
      "textDocument/completion",
      { textDocument: { uri }, position: { line: 1, character: line.length } },
    );
    const list = resultOf<CompletionList>(response);

    expect(list.items.map((item) => item.label)).toEqual(["capabilities"]);
    expect(list.items[0]?.textEdit).toEqual({
      range: {
        start: { line: 1, character: line.indexOf("cap") },
        end: { line: 1, character: line.length },
      },
      newText: "capabilities",
    });
  });
});

const NAVIGATION_SOURCE = [
  "schema PatchResult {",
  "  summary: string",
  "}",
  "",
  "agent Fixer {",
  '  runner: mock, workspace: "."',
  "}",
  "",
  "flow Repair(task: string) {",
  '  let fix = use Fixer<PatchResult>("fix")',
  "  return fix",
  "}",
  "",
].join("\n");

describe("LanguageServer navigation", () => {
  async function openNavigationDocument() {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-navigation.sb";
    await open(server, uri, NAVIGATION_SOURCE);
    return { server, sent, uri };
  }

  test("resolves a definition from a schema reference", async () => {
    const { server, sent, uri } = await openNavigationDocument();

    const response = await request(server, sent, 1, "textDocument/definition", {
      textDocument: { uri },
      position: { line: 9, character: 22 },
    });

    expect(resultOf<Location>(response)).toEqual({
      uri,
      range: {
        start: { line: 0, character: 7 },
        end: { line: 0, character: 18 },
      },
    });
  });

  test("returns the declaration itself as a definition", async () => {
    const { server, sent, uri } = await openNavigationDocument();

    const response = await request(server, sent, 1, "textDocument/definition", {
      textDocument: { uri },
      position: { line: 8, character: 5 },
    });

    expect(resultOf<Location>(response)).toEqual({
      uri,
      range: {
        start: { line: 8, character: 5 },
        end: { line: 8, character: 11 },
      },
    });
  });

  test("finds references to an agent and includes the declaration", async () => {
    const { server, sent, uri } = await openNavigationDocument();

    const response = await request(server, sent, 1, "textDocument/references", {
      textDocument: { uri },
      position: { line: 9, character: 17 },
      context: { includeDeclaration: true },
    });

    expect(resultOf<Location[]>(response)).toEqual([
      {
        uri,
        range: {
          start: { line: 4, character: 6 },
          end: { line: 4, character: 11 },
        },
      },
      {
        uri,
        range: {
          start: { line: 9, character: 16 },
          end: { line: 9, character: 21 },
        },
      },
    ]);
  });

  test("renames a local binding and its references", async () => {
    const { server, sent, uri } = await openNavigationDocument();

    const response = await request(server, sent, 1, "textDocument/rename", {
      textDocument: { uri },
      position: { line: 10, character: 9 },
      newName: "repair",
    });

    expect(resultOf<WorkspaceEdit>(response)).toEqual({
      changes: {
        [uri]: [
          {
            range: {
              start: { line: 9, character: 6 },
              end: { line: 9, character: 9 },
            },
            newText: "repair",
          },
          {
            range: {
              start: { line: 10, character: 9 },
              end: { line: 10, character: 12 },
            },
            newText: "repair",
          },
        ],
      },
    });
  });

  test("prepares a rename and rejects invalid identifiers", async () => {
    const { server, sent, uri } = await openNavigationDocument();

    const prepared = await request(
      server,
      sent,
      1,
      "textDocument/prepareRename",
      {
        textDocument: { uri },
        position: { line: 10, character: 9 },
      },
    );
    expect(resultOf<PrepareRenameResult>(prepared)).toEqual({
      range: {
        start: { line: 10, character: 9 },
        end: { line: 10, character: 12 },
      },
      placeholder: "fix",
    });

    const invalid = await request(server, sent, 2, "textDocument/rename", {
      textDocument: { uri },
      position: { line: 10, character: 9 },
      newName: "not valid",
    });
    expect(errorOf(invalid).code).toBe(-32602);
  });

  test("hovers a reference with the target declaration", async () => {
    const { server, sent, uri } = await openNavigationDocument();

    const response = await request(server, sent, 1, "textDocument/hover", {
      textDocument: { uri },
      position: { line: 9, character: 22 },
    });
    const hover = resultOf<Hover>(response);

    expect(hover.contents.kind).toBe("markdown");
    expect(hover.contents.value).toContain("**schema** `PatchResult`");
    expect(hover.contents.value).toContain("`summary: string`");
  });

  test("hovers a binding with its inferred type", async () => {
    const { server, sent, uri } = await openNavigationDocument();

    const response = await request(server, sent, 1, "textDocument/hover", {
      textDocument: { uri },
      position: { line: 10, character: 9 },
    });
    const hover = resultOf<Hover>(response);

    expect(hover.contents.value).toBe("**let** `fix: PatchResult`");
  });

  test("renames a check reference without touching the keyword", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-check-rename.sb";
    await open(
      server,
      uri,
      [
        "check Tests {",
        '  run: "bun test",',
        '  cwd: ".",',
        "  timeout: 30s",
        "}",
        "",
        "flow main() {",
        "  let run = check Tests",
        "  return run.ok",
        "}",
        "",
      ].join("\n"),
    );

    const response = await request(server, sent, 1, "textDocument/rename", {
      textDocument: { uri },
      position: { line: 7, character: 19 },
      newName: "Suite",
    });

    expect(resultOf<WorkspaceEdit>(response)).toEqual({
      changes: {
        [uri]: [
          {
            range: {
              start: { line: 0, character: 6 },
              end: { line: 0, character: 11 },
            },
            newText: "Suite",
          },
          {
            range: {
              start: { line: 7, character: 18 },
              end: { line: 7, character: 23 },
            },
            newText: "Suite",
          },
        ],
      },
    });
  });

  test("returns no definition or references for unknown documents", async () => {
    const { server, sent } = createHarness();
    const params = {
      textDocument: { uri: "file:///tmp/missing-navigation.sb" },
      position: { line: 0, character: 0 },
    };

    const definition = await request(
      server,
      sent,
      1,
      "textDocument/definition",
      params,
    );
    expect(resultOf(definition)).toBeNull();

    const references = await request(
      server,
      sent,
      2,
      "textDocument/references",
      params,
    );
    expect(resultOf(references)).toEqual([]);
  });

  test("excludes the declaration when includeDeclaration is false", async () => {
    const { server, sent, uri } = await openNavigationDocument();

    const response = await request(server, sent, 1, "textDocument/references", {
      textDocument: { uri },
      position: { line: 9, character: 17 },
      context: { includeDeclaration: false },
    });

    expect(resultOf<Location[]>(response)).toEqual([
      {
        uri,
        range: {
          start: { line: 9, character: 16 },
          end: { line: 9, character: 21 },
        },
      },
    ]);
  });

  test("returns null for rename and prepareRename without a symbol", async () => {
    const { server, sent, uri } = await openNavigationDocument();

    const rename = await request(server, sent, 1, "textDocument/rename", {
      textDocument: { uri },
      position: { line: 0, character: 0 },
      newName: "Renamed",
    });
    expect(resultOf(rename)).toBeNull();

    const prepared = await request(
      server,
      sent,
      2,
      "textDocument/prepareRename",
      { textDocument: { uri }, position: { line: 0, character: 0 } },
    );
    expect(resultOf(prepared)).toBeNull();
  });

  test("returns empty results for every tool on an unknown document", async () => {
    const { server, sent } = createHarness();
    const uri = "file:///tmp/sam-lsp-unknown-tools.sb";
    const textDocument = { uri };
    const position = { line: 0, character: 0 };

    const symbols = await request(
      server,
      sent,
      1,
      "textDocument/documentSymbol",
      { textDocument },
    );
    expect(resultOf(symbols)).toEqual([]);

    const hover = await request(server, sent, 2, "textDocument/hover", {
      textDocument,
      position,
    });
    expect(resultOf(hover)).toBeNull();

    const rename = await request(server, sent, 3, "textDocument/rename", {
      textDocument,
      position,
      newName: "Renamed",
    });
    expect(resultOf(rename)).toBeNull();

    const prepared = await request(
      server,
      sent,
      4,
      "textDocument/prepareRename",
      { textDocument, position },
    );
    expect(resultOf(prepared)).toBeNull();

    const formatting = await request(
      server,
      sent,
      5,
      "textDocument/formatting",
      { textDocument, options: {} },
    );
    expect(resultOf(formatting)).toBeNull();
  });
});
