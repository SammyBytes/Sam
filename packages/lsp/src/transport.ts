import type { JsonRpcIncoming, JsonRpcOutgoing } from "./protocol";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Raised when the byte stream is not valid LSP/JSON-RPC framing. */
export class ProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProtocolError";
  }
}

/** Encodes one JSON-RPC message with `Content-Length` framing. */
export function encodeMessage(message: JsonRpcOutgoing): string {
  const body = JSON.stringify(message);
  const length = encoder.encode(body).length;
  return `Content-Length: ${length}\r\n\r\n${body}`;
}

/**
 * Incrementally decodes `Content-Length` framed JSON-RPC messages.
 *
 * @remarks
 * Chunks may split headers, bodies or UTF-8 sequences arbitrarily. Each
 * {@link feed} call returns every complete message in the accumulated bytes.
 */
export class MessageReader {
  private buffer: Uint8Array = new Uint8Array(0);
  private expectedLength: number | undefined;

  /**
   * Adds a raw chunk and returns all complete messages it completes.
   *
   * @param chunk - Raw bytes or text from the input stream.
   * @throws {@link ProtocolError} when a header or body is invalid.
   */
  feed(chunk: Uint8Array | string): JsonRpcIncoming[] {
    const bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk;
    this.buffer = concat(this.buffer, bytes);
    const messages: JsonRpcIncoming[] = [];

    for (;;) {
      if (this.expectedLength === undefined) {
        const headerEnd = findHeaderEnd(this.buffer);
        if (headerEnd === -1) break;

        const header = decoder.decode(this.buffer.subarray(0, headerEnd));
        this.expectedLength = parseContentLength(header);
        this.buffer = this.buffer.subarray(headerEnd + 4);
      }

      if (this.buffer.length < this.expectedLength) break;

      const body = this.buffer.subarray(0, this.expectedLength);
      this.buffer = this.buffer.subarray(this.expectedLength);
      this.expectedLength = undefined;

      const text = decoder.decode(body);
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new ProtocolError("Invalid JSON in message body");
      }
      messages.push(parsed as JsonRpcIncoming);
    }

    return messages;
  }
}

function concat(left: Uint8Array, right: Uint8Array): Uint8Array {
  if (left.length === 0) return right;
  const joined = new Uint8Array(left.length + right.length);
  joined.set(left, 0);
  joined.set(right, left.length);
  return joined;
}

/** Returns the index of `\r\n\r\n`, or `-1` when it is not complete yet. */
function findHeaderEnd(buffer: Uint8Array): number {
  for (let index = 0; index <= buffer.length - 4; index += 1) {
    if (
      buffer[index] === 13 &&
      buffer[index + 1] === 10 &&
      buffer[index + 2] === 13 &&
      buffer[index + 3] === 10
    ) {
      return index;
    }
  }
  return -1;
}

function parseContentLength(header: string): number {
  let contentLength: number | undefined;

  for (const line of header.split("\r\n")) {
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const name = line.slice(0, separator).trim().toLowerCase();
    if (name !== "content-length") continue;
    const raw = line.slice(separator + 1).trim();
    if (!/^\d+$/.test(raw)) {
      throw new ProtocolError(`Invalid Content-Length: '${raw}'`);
    }
    contentLength = Number(raw);
  }

  if (contentLength === undefined) {
    throw new ProtocolError("Missing Content-Length header");
  }
  return contentLength;
}
