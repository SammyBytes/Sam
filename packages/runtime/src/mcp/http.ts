/** A remote server: one POST per message, answered with JSON or an event stream. */
import { isObject, McpError, type Message, type Transport } from "./types";

const MAX_ANSWER_CHARS = 8 * 1024 * 1024;
const NOTIFY_TIMEOUT_MS = 10_000;

export function httpTransport(url: string, token?: string): Transport {
  let session: string | undefined;

  const post = async (message: Message, headers: Record<string, string>, timeoutMs: number): Promise<Response> => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(session ? { "mcp-session-id": session } : {}),
        ...headers,
      },
      body: JSON.stringify(message),
      // a redirect could carry the token to another host
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    }).catch(() => {
      throw new McpError("The server could not be reached, or did not answer in time.");
    });
    session = response.headers.get("mcp-session-id") ?? session;
    if (response.ok) return response;
    await response.body?.cancel();
    throw new McpError(`The server answered HTTP ${response.status}.`, response.status);
  };

  return {
    async request(message, headers, timeoutMs) {
      const response = await post(message, headers, timeoutMs);
      return readAnswer(response, message.id);
    },
    async notify(message, headers) {
      await (await post(message, headers, NOTIFY_TIMEOUT_MS)).body?.cancel();
    },
    async close() {},
  };
}

/** Reads only as far as the answer to `id`: a stream may stay open after it. */
async function readAnswer(response: Response, id: Message["id"]): Promise<Message> {
  const events = response.headers.get("content-type")?.includes("text/event-stream") ?? false;
  const decoder = new TextDecoder();
  let text = "";
  try {
    for await (const chunk of response.body ?? []) {
      text += decoder.decode(chunk, { stream: true });
      if (text.length > MAX_ANSWER_CHARS) throw new McpError("The server sent an answer that is too large.");
      const found = events ? fromEvents(text, id) : undefined;
      if (found) return found;
    }
  } catch (error) {
    if (error instanceof McpError) throw error;
    throw new McpError("The server's answer could not be read.");
  }
  const found = events ? fromEvents(`${text}\n\n`, id) : answerIn(text, id);
  if (found) return found;
  throw new McpError("The server did not answer the request.");
}

/** Looks through the events already complete, which end with a blank line. */
function fromEvents(text: string, id: Message["id"]): Message | undefined {
  const complete = text.split(/\r?\n\r?\n/).slice(0, -1);
  for (const event of complete) {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:"));
    const found = answerIn(data.map((line) => line.slice(5).trimStart()).join("\n"), id);
    if (found) return found;
  }
  return undefined;
}

function answerIn(json: string, id: Message["id"]): Message | undefined {
  try {
    const value: unknown = JSON.parse(json);
    return isObject(value) && value.id === id && value.method === undefined ? (value as unknown as Message) : undefined;
  } catch {
    return undefined;
  }
}
