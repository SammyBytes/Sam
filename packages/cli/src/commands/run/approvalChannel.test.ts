import { describe, expect, test } from "bun:test";
import { approvalChannel } from "./approvalChannel";

function channel() {
  let host!: ReadableStreamDefaultController<Uint8Array>;
  const input = new ReadableStream<Uint8Array>({ start: (controller) => void (host = controller) });
  const written: string[] = [];
  const subject = approvalChannel(input, (line) => written.push(line));
  const send = (text: string) => host.enqueue(new TextEncoder().encode(text));
  return { subject, written, send, end: () => host.close() };
}

const ask = { message: "Pay?", data: "100" };

describe("approvalChannel", () => {
  test("writes the question and takes the matching answer", async () => {
    const { subject, written, send } = channel();
    const answer = subject.approver(ask);
    expect(JSON.parse(written[0]!)).toEqual({ type: "approval:request", id: 1, ...ask });
    send('{"id":7,"approved":true}\n{"id":1,');
    send('"approved":true}\n');

    expect(await answer).toBe(true);
    subject.close();
  });

  test.each(['{"id":1,"approved":"yes"}', '{"id":1}', "yes", '{"approved":true}'])("does not take %s as a yes", async (reply) => {
    const { subject, send, end } = channel();
    const answer = subject.approver(ask);
    send(`${reply}\n`);
    end();

    expect(await answer).toBe(false);
  });

  test("denies what is open and what comes after the input closes", async () => {
    const { subject, end } = channel();
    const open = subject.approver(ask);
    end();

    expect(await open).toBe(false);
    expect(await subject.approver(ask)).toBe(false);
  });

  test("denies a cancelled question", async () => {
    const { subject } = channel();
    const cancel = new AbortController();
    const answer = subject.approver(ask, cancel.signal);
    cancel.abort();

    expect(await answer).toBe(false);
    subject.close();
  });

  test("reads the arguments line first", async () => {
    const { subject, send } = channel();
    send('["a","b"]\n');

    expect(await subject.nextLine()).toBe('["a","b"]');
    subject.close();
  });
});
