/** A local server: one JSON message per line on its standard input and output. */
import { isObject, McpError, type Message, type Transport } from "./types";

const MAX_MESSAGE_CHARS = 8 * 1024 * 1024;
const EXIT_WAIT_MS = 2_000;

interface Waiting {
  resolve(message: Message): void;
  reject(error: McpError): void;
}

export interface StdioOptions {
  command: string[];
  /** The only variables the server gets. */
  env: Record<string, string>;
  cwd: string;
}

export function stdioTransport({ command, env, cwd }: StdioOptions): Transport {
  const child = start(command, env, cwd);
  const waiting = new Map<number | string, Waiting>();
  const write = (message: Message) => {
    child.stdin.write(`${JSON.stringify(message)}\n`);
    child.stdin.flush();
  };
  const failAll = (reason: string) => {
    for (const { reject } of waiting.values()) reject(new McpError(reason));
    waiting.clear();
  };
  let closed: string | undefined;

  void readLines(child.stdout, (line) => receive(line, waiting, write))
    .catch(() => {})
    .then(() => {
      closed = "The server stopped before answering.";
      failAll(closed);
    });

  return {
    async request(message, _headers, timeoutMs) {
      if (closed) throw new McpError(closed);
      const id = message.id as number;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const answer = new Promise<Message>((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        timer = setTimeout(() => reject(new McpError(`The server did not answer in ${timeoutMs}ms.`)), timeoutMs);
      });
      try {
        write(message);
        return await answer;
      } finally {
        clearTimeout(timer);
        waiting.delete(id);
      }
    },
    async notify(message) {
      write(message);
    },
    async close() {
      await stop(child);
    },
  };
}

function start(command: string[], env: Record<string, string>, cwd: string) {
  try {
    // its log is not read: it could carry the secrets the server was given
    return Bun.spawn(command, { env, cwd, stdin: "pipe", stdout: "pipe", stderr: "ignore" });
  } catch {
    throw new McpError(`Could not start '${command[0]}'.`);
  }
}

function receive(line: string, waiting: Map<number | string, Waiting>, write: (message: Message) => void): void {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (!isObject(message)) return;
  const { id, method } = message as unknown as Message;
  if (id === undefined) return;
  if (method === undefined) return waiting.get(id)?.resolve(message as unknown as Message);
  // a server's own request: Sam offers nothing but the answer to `ping`
  write(method === "ping" ? { jsonrpc: "2.0", id, result: {} } : { jsonrpc: "2.0", id, error: { code: -32601, message: "Not supported" } });
}

async function readLines(stream: ReadableStream<Uint8Array>, onLine: (line: string) => void): Promise<void> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) onLine(line);
    if (buffer.length > MAX_MESSAGE_CHARS) throw new McpError("The server sent a message that is too large.");
  }
}

async function stop(child: ReturnType<typeof start>): Promise<void> {
  try {
    child.stdin.end();
  } catch {
    // already gone
  }
  const exited = () => Promise.race([child.exited.then(() => true), Bun.sleep(EXIT_WAIT_MS).then(() => false)]);
  if (await exited()) return;
  child.kill();
  if (await exited()) return;
  child.kill(9);
}
