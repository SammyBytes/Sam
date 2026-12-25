/**
 * `approve` answered by whoever started the run (`sam serve`, Sam Studio):
 * the question goes out as one JSON line on stdout, the answer comes back as
 * one line on stdin. No agent has a handle to either.
 */
import type { Approver } from "@sam-lang/runtime";

export interface ApprovalRequestLine {
  type: "approval:request";
  id: number;
  message: string;
  data: string;
}

export function approvalChannel(input: ReadableStream<Uint8Array>, write: (line: string) => void) {
  const reader = input.getReader();
  const decoder = new TextDecoder();
  const waiting = new Map<number, (approved: boolean) => void>();
  let buffered = "";
  let asked = 0;
  let closed = false;

  const nextLine = async (): Promise<string | undefined> => {
    while (!buffered.includes("\n")) {
      const { value, done } = await reader.read();
      if (done) return undefined;
      buffered += decoder.decode(value, { stream: true });
    }
    const end = buffered.indexOf("\n");
    const line = buffered.slice(0, end);
    buffered = buffered.slice(end + 1);
    return line;
  };

  const listen = async (): Promise<void> => {
    for (let line = await nextLine(); line !== undefined; line = await nextLine()) answer(line);
    closed = true;
    for (const settle of waiting.values()) settle(false);
  };

  const answer = (line: string): void => {
    const reply = parse(line);
    // only an explicit yes to a question that is open counts
    if (reply) waiting.get(reply.id)?.(reply.approved === true);
  };

  let listening: Promise<void> | undefined;

  const approver: Approver = ({ message, data }, signal) =>
    new Promise<boolean>((resolve) => {
      listening ??= listen().catch(() => {});
      if (closed || signal?.aborted) return resolve(false);
      const id = ++asked;
      const settle = (approved: boolean) => {
        waiting.delete(id);
        resolve(approved);
      };
      waiting.set(id, settle);
      signal?.addEventListener("abort", () => settle(false), { once: true });
      write(JSON.stringify({ type: "approval:request", id, message, data } satisfies ApprovalRequestLine));
    });

  return {
    approver,
    /** The first line, for a host that also sends the flow's arguments this way. */
    nextLine,
    close: () => void reader.cancel().catch(() => {}),
  };
}

function parse(line: string): { id: number; approved: unknown } | undefined {
  try {
    const value = JSON.parse(line) as { id?: unknown; approved?: unknown };
    return typeof value?.id === "number" ? { id: value.id, approved: value.approved } : undefined;
  } catch {
    return undefined;
  }
}
