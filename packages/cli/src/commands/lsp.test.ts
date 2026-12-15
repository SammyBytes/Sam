import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { MessageReader, encodeMessage } from "@sam-lang/lsp";

const ROOT = join(import.meta.dir, "../../../..");
const CLI = join(import.meta.dir, "../cli.ts");

describe("sam lsp", () => {
  test("speaks LSP over stdio and exits cleanly", async () => {
    const proc = Bun.spawn({
      cmd: [process.execPath, CLI, "lsp"],
      cwd: ROOT,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });

    proc.stdin.write(
      encodeMessage({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { processId: null, rootUri: null, capabilities: {} },
      }) +
        encodeMessage({ jsonrpc: "2.0", id: 2, method: "shutdown" }) +
        encodeMessage({ jsonrpc: "2.0", method: "exit" }),
    );
    proc.stdin.end();

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);

    expect(stderr).toBe("");
    expect(exitCode).toBe(0);

    const reader = new MessageReader();
    const messages = reader.feed(stdout);
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: {
        capabilities: {
          positionEncoding: "utf-16",
          textDocumentSync: 1,
          documentSymbolProvider: true,
          hoverProvider: true,
          documentFormattingProvider: true,
        },
        serverInfo: { name: "sam-lsp" },
      },
    });
    expect(messages[1]).toEqual({
      jsonrpc: "2.0",
      id: 2,
      result: null,
    });
  });
});
