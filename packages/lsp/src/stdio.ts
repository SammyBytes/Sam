import { ErrorCode } from "./protocol";
import { LanguageServer } from "./server";
import {
  MessageReader,
  ProtocolError,
  encodeMessage,
} from "./transport";

/** Minimal writable text stream used by the stdio transport. */
export interface TextOutput {
  write(chunk: string): unknown;
}

/** Options for {@link serveStdio}; defaults use the process streams. */
export interface StdioServerOptions {
  /** Byte/text stream carrying client messages. Defaults to stdin. */
  input?: AsyncIterable<Uint8Array | string>;
  /** Destination for framed server messages. Defaults to stdout. */
  output?: TextOutput;
  /** Sink for internal errors. Defaults to stderr. */
  log?: (message: string) => void;
}

/**
 * Runs the language server over `Content-Length` framed stdio.
 *
 * @remarks
 * The loop handles messages in arrival order and stops after the `exit`
 * notification. EOF without `exit` returns `1`; after `shutdown` it returns
 * `0`, matching the LSP lifecycle contract.
 *
 * @returns Process exit code: `0` after shutdown and exit, `1` otherwise.
 */
export async function serveStdio(
  options: StdioServerOptions = {},
): Promise<number> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const log =
    options.log ??
    ((message: string) => {
      process.stderr.write(`${message}\n`);
    });

  const reader = new MessageReader();
  const server = new LanguageServer({
    send: (message) => {
      output.write(encodeMessage(message));
    },
    log,
  });

  try {
    for await (const chunk of input) {
      for (const message of reader.feed(chunk)) {
        await server.handleMessage(message);
        if (server.isExited) return server.exitCode ?? 0;
      }
    }
  } catch (error) {
    if (error instanceof ProtocolError) {
      output.write(
        encodeMessage({
          jsonrpc: "2.0",
          id: null,
          error: { code: ErrorCode.ParseError, message: error.message },
        }),
      );
      return 1;
    }
    throw error;
  }

  return server.shutdownReceived ? 0 : 1;
}
