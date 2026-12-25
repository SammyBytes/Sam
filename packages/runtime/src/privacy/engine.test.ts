import { afterAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import { defineApi } from "../api/client";
import { createRuntime } from "../engine";
import { sensitive } from "./sensitive";

/** A provider that records what it was sent and echoes the placeholder. */
const sent: string[] = [];
const server = Bun.serve({
  port: 0,
  async fetch(request) {
    if (new URL(request.url).pathname === "/claim") return Response.json({ nationalId: "001-1234567-8" });
    const body = await request.text();
    sent.push(body);
    const content = JSON.stringify({ reply: "for <nationalId_1>" });
    return Response.json({ choices: [{ message: { content } }] });
  },
});
afterAll(() => server.stop(true));

describe("a run with sensitive data", () => {
  test("never sends a marked value to the model, and gives it back afterwards", async () => {
    const url = `http://127.0.0.1:${server.port}`;
    const api = defineApi({ name: "Get", method: "GET", baseUrl: url, path: "/claim", params: [], returns: z.object({ nationalId: sensitive(z.string()) }), timeoutMs: 2_000, retries: 0, maxCalls: 1 });
    const sam = createRuntime(
      [{ name: "A", provider: "P", model: "m", systemPrompt: "Client 001-1234567-8 is known." }],
      [{ name: "P", protocol: "openai-compatible", baseUrl: url, apiKey: "key-for-test-only" }],
    );

    await sam.call(api, []);
    const answer = await sam.use("A", "Answer 001-1234567-8", z.object({ reply: z.string() }));

    expect(answer).toMatchObject({ ok: true, value: { reply: "for 001-1234567-8" } });
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain("001-1234567-8");
    expect(sent[0]).toContain("<nationalId_1>");
    sam.dispose();
  });

  test("does not call the model when the protector fails", async () => {
    sent.length = 0;
    const sam = createRuntime([{ name: "A", provider: "P", model: "m" }], [{ name: "P", protocol: "openai-compatible", baseUrl: `http://127.0.0.1:${server.port}`, apiKey: "key-for-test-only" }], {
      protector: async () => {
        throw new Error("down");
      },
    });

    const answer = await sam.useUnsafe("A", "private text");

    expect(answer).toMatchObject({ ok: false, error: { code: "DATA_PROTECTION_FAILED" } });
    expect(JSON.stringify(answer)).not.toContain("private text");
    expect(sent).toHaveLength(0);
    sam.dispose();
  });
});
