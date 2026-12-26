import { afterAll, describe, expect, test } from "bun:test";
import { summarize } from "./sam";

let record: unknown;
const seen: { auth: string | null; key: string | null; body: unknown }[] = [];
const server = Bun.serve({
  port: 0,
  async fetch(request) {
    if (request.method !== "POST") return Response.json(record);
    seen.push({ auth: request.headers.get("authorization"), key: request.headers.get("idempotency-key"), body: await request.json() });
    return Response.json({ run: "r1" }, { status: 202 });
  },
});
afterAll(() => server.stop(true));
const sam = { url: `http://127.0.0.1:${server.port}`, secret: "s3cret", pollMs: 1 };

describe("summarize", () => {
  test("starts a run with exactly the flow's parameters and returns its text", async () => {
    record = { state: "done", exitCode: 0, result: { result: { text: "hola" } } };
    expect(await summarize(sam, "o", "r", "daily-1")).toBe("hola");
    expect(seen.at(-1)).toEqual({ auth: "Bearer s3cret", key: "daily-1", body: { owner: "o", repo: "r" } });
  });

  test("says which error a failed run had", async () => {
    const error = { code: "API_HTTP_ERROR" };
    record = { state: "done", exitCode: 6, result: { result: { ok: false, error }, error } };
    expect(summarize(sam, "o", "r")).rejects.toThrow("API_HTTP_ERROR");
  });
});
