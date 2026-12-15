import { describe, expect, test } from "bun:test";
import type { JsonRpcIncoming } from "./protocol";
import { serveStdio } from "./stdio";
import { MessageReader, encodeMessage } from "./transport";

function chunksOf(
  chunks: Array<Uint8Array | string>,
): AsyncIterable<Uint8Array | string> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk;
    },
  };
}

function decodeOutput(chunks: string[]): JsonRpcIncoming[] {
  const reader = new MessageReader();
  return reader.feed(chunks.join(""));
}

describe("serveStdio", () => {
  test("handles framed messages across chunk boundaries and exits after exit", async () => {
    const raw = new TextEncoder().encode(
      encodeMessage({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {},
      }) +
        encodeMessage({
          jsonrpc: "2.0",
          method: "textDocument/didOpen",
          params: {
            textDocument: {
              uri: "untitled:Test",
              languageId: "sam",
              version: 1,
              text: "agent {",
            },
          },
        }) +
        encodeMessage({ jsonrpc: "2.0", id: 2, method: "shutdown" }) +
        encodeMessage({ jsonrpc: "2.0", method: "exit" }),
    );
    const chunks: Uint8Array[] = [];
    for (let index = 0; index < raw.length; index += 11) {
      chunks.push(raw.subarray(index, index + 11));
    }

    const output: string[] = [];
    const logs: string[] = [];
    const code = await serveStdio({
      input: chunksOf(chunks),
      output: { write: (chunk) => output.push(chunk) },
      log: (message) => logs.push(message),
    });

    expect(code).toBe(0);
    expect(logs).toEqual([]);
    const messages = decodeOutput(output);
    expect(messages).toHaveLength(3);
    expect(messages[0]).toMatchObject({
      id: 1,
      result: {
        capabilities: {
          textDocumentSync: 1,
          documentSymbolProvider: true,
          hoverProvider: true,
          documentFormattingProvider: true,
        },
      },
    });
    expect(messages[1]).toMatchObject({
      method: "textDocument/publishDiagnostics",
      params: {
        uri: "untitled:Test",
        diagnostics: [{ code: "syntax", severity: 1 }],
      },
    });
    expect(messages[2]).toMatchObject({ id: 2, result: null });
  });

  test("responds with ParseError to malformed frames", async () => {
    const output: string[] = [];
    const code = await serveStdio({
      input: chunksOf(["Content-Length: 3\r\n\r\n{ x"]),
      output: { write: (chunk) => output.push(chunk) },
      log: () => {},
    });

    expect(code).toBe(1);
    const messages = decodeOutput(output);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Invalid JSON in message body" },
    });
  });

  test("returns 1 on EOF without shutdown and 0 when shutdown preceded EOF", async () => {
    const initialize = encodeMessage({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
    });
    const output: string[] = [];
    const initializedOnly = await serveStdio({
      input: chunksOf([initialize]),
      output: { write: (chunk) => output.push(chunk) },
      log: () => {},
    });
    expect(initializedOnly).toBe(1);

    const shutdownOutput: string[] = [];
    const shutdownOnly = await serveStdio({
      input: chunksOf([
        encodeMessage({ jsonrpc: "2.0", id: 1, method: "shutdown" }),
      ]),
      output: { write: (chunk) => shutdownOutput.push(chunk) },
      log: () => {},
    });
    expect(shutdownOnly).toBe(0);
  });
});
