import { describe, expect, test } from "bun:test";
import { ErrorCode } from "./protocol";
import {
  MessageReader,
  ProtocolError,
  encodeMessage,
} from "./transport";

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value);

describe("transport", () => {
  test("encodes Content-Length by UTF-8 byte length and round-trips", () => {
    const message = {
      jsonrpc: "2.0" as const,
      id: 1,
      result: { text: "hola 😀 ñ" },
    };

    const encoded = encodeMessage(message);
    expect(encoded).toContain(
      `Content-Length: ${bytes(JSON.stringify(message)).length}\r\n\r\n`,
    );

    const reader = new MessageReader();
    expect(reader.feed(bytes(encoded))).toEqual([message]);
  });

  test("reassembles messages split at arbitrary byte boundaries", () => {
    const first = {
      jsonrpc: "2.0" as const,
      method: "textDocument/didOpen",
      params: { text: "áé😀" },
    };
    const second = {
      jsonrpc: "2.0" as const,
      id: "two",
      method: "shutdown",
    };
    const raw = bytes(encodeMessage(first) + encodeMessage(second));
    const reader = new MessageReader();
    const received: unknown[] = [];

    for (const byte of raw) {
      received.push(...reader.feed(new Uint8Array([byte])));
    }

    expect(received).toEqual([first, second]);
  });

  test("accepts string chunks and multiple messages per chunk", () => {
    const first = { jsonrpc: "2.0" as const, id: 1, method: "initialize" };
    const second = { jsonrpc: "2.0" as const, method: "exit" };
    const reader = new MessageReader();

    expect(reader.feed(encodeMessage(first) + encodeMessage(second))).toEqual([
      first,
      second,
    ]);
  });

  test("parses case-insensitive headers with extra fields", () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" });
    const frame = `content-length: ${bytes(body).length}\r\nContent-Type: application/vscode-jsonrpc; charset=utf-8\r\n\r\n${body}`;
    const reader = new MessageReader();

    expect(reader.feed(bytes(frame))).toEqual([
      { jsonrpc: "2.0", id: 1, method: "initialize" },
    ]);
  });

  test("rejects missing, malformed and invalid JSON payloads", () => {
    const missingHeader = new MessageReader();
    expect(() => missingHeader.feed(bytes("X: 1\r\n\r\n{}"))).toThrow(
      ProtocolError,
    );

    const badLength = new MessageReader();
    expect(() =>
      badLength.feed(bytes("Content-Length: nope\r\n\r\n{}")),
    ).toThrow(ProtocolError);

    const invalidJson = new MessageReader();
    expect(() => invalidJson.feed(bytes("Content-Length: 3\r\n\r\n{ x"))).toThrow(
      ProtocolError,
    );
  });

  test("exports the JSON-RPC parse error code", () => {
    expect(ErrorCode.ParseError).toBe(-32700);
  });
});
