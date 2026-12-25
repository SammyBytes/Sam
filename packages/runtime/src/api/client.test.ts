import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { withheldNames } from "../engine/secrets";
import { createApiClient, defineApi, type ApiClientOptions } from "./client";
import { MAX_RESPONSE_BYTES } from "./response";
import type { ApiDefinition } from "./types";

const seen: { method: string; path: string; auth: string | null; key: string | null; body: string }[] = [];
let answer: (path: string) => Response = () => Response.json({ id: "r1", secret: "extra" });

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const url = new URL(request.url);
    seen.push({ method: request.method, path: url.pathname + url.search, auth: request.headers.get("authorization"), key: request.headers.get("idempotency-key"), body: await request.text() });
    return answer(url.pathname);
  },
});
afterAll(() => server.stop(true));
beforeEach(() => {
  seen.length = 0;
  answer = () => Response.json({ id: "r1", secret: "extra" });
});

const api = (over: Partial<ApiDefinition> = {}): ApiDefinition => ({
  name: "Call",
  method: "GET",
  baseUrl: `http://127.0.0.1:${server.port}`,
  path: "/items/{id}",
  params: ["id"],
  returns: z.object({ id: z.string() }),
  timeoutMs: 2_000,
  retries: 0,
  maxCalls: 10,
  ...over,
});
const call = (options: ApiClientOptions = {}) => createApiClient({ sleep: async () => {}, ...options });
const code = (result: { ok: boolean; error?: { code: string } }) => (result.ok ? "ok" : result.error!.code);

describe("api client", () => {
  test("sends the token and keeps only the declared fields", async () => {
    const result = await call()(api({ token: "tok-123456789" }), ["a b/?x"]);

    expect(result).toEqual({ ok: true, value: { id: "r1" } });
    expect(seen[0]).toMatchObject({ method: "GET", path: "/items/a%20b%2F%3Fx", auth: "Bearer tok-123456789" });
  });

  test("never lets a value leave its path segment", async () => {
    for (const id of ["", ".", "..", undefined]) {
      expect(code(await call()(api(), [id]))).toBe("API_REQUEST_INVALID");
    }
    expect(seen).toHaveLength(0);
  });

  test("does not follow a redirect, so the token stays on its host", async () => {
    answer = (path) => (path === "/elsewhere" ? Response.json({ id: "stolen" }) : Response.redirect(`http://localhost:${server.port}/elsewhere`, 302));

    expect(code(await call()(api({ token: "tok-123456789" }), ["1"]))).toBe("API_HTTP_ERROR");
    expect(seen).toHaveLength(1);
  });

  test("refuses hosts the project does not allow, and unsafe base URLs", async () => {
    expect(code(await call()(api(), ["1"]))).toBe("ok");
    expect(code(await createApiClient({ allowedHosts: ["crm.example.com"] })(api(), ["1"]))).toBe("API_HOST_NOT_ALLOWED");
    for (const baseUrl of ["", "http://example.com", "https://u:p@example.com"]) {
      expect(code(await call()(api({ baseUrl }), ["1"]))).toBe("API_CONFIG_ERROR");
    }
    expect(code(await call()(api({ token: "" }), ["1"]))).toBe("API_CONFIG_ERROR");
    expect(seen).toHaveLength(1);
  });

  test("rejects too much data or the wrong shape without quoting it", async () => {
    answer = () => new Response("x".repeat(MAX_RESPONSE_BYTES + 1));
    expect(code(await call()(api(), ["1"]))).toBe("API_RESPONSE_INVALID");

    answer = () => Response.json({ id: 42, private: "4111-1111" });
    const result = await call()(api(), ["1"]);
    expect(code(result)).toBe("API_RESPONSE_INVALID");
    expect(JSON.stringify(result)).not.toContain("4111");
  });

  test("retries a write only with an idempotency key, repeating the same one", async () => {
    answer = () => new Response("busy", { status: 503 });
    const write = { method: "POST", path: "/items", params: ["note"], body: "note", retries: 2 } as const;

    await call()(api(write), [{ text: "hi" }]);
    expect(seen).toHaveLength(1);

    seen.length = 0;
    await call()(api({ ...write, idempotencyHeader: "Idempotency-Key" }), [{ text: "hi" }]);
    expect(seen.map((request) => request.body)).toEqual(Array(3).fill('{"text":"hi"}'));
    expect(new Set(seen.map((request) => request.key)).size).toBe(1);
  });

  test("stops at max_calls without sending", async () => {
    const run = call();
    await run(api({ maxCalls: 1 }), ["1"]);

    expect(code(await run(api({ maxCalls: 1 }), ["1"]))).toBe("API_CALL_LIMIT");
    expect(seen).toHaveLength(1);
  });

  test("says the request may have been applied when a 2xx body breaks", async () => {
    answer = () => new Response(new ReadableStream({ start: (body) => body.enqueue(new TextEncoder().encode('{"id":')) }));
    const result = await call()(api({ method: "POST", path: "/items", params: ["note"], body: "note", timeoutMs: 50 }), ["x"]);

    expect(result).toMatchObject({ ok: false, error: { code: "API_RESPONSE_INVALID", status: 200 } });
  });

  test("stops waiting to retry when the run is cancelled", async () => {
    answer = () => new Response("busy", { status: 503 });
    const controller = new AbortController();
    const run = createApiClient({ sleep: () => new Promise(() => {}) });
    setTimeout(() => controller.abort(), 30);

    const result = await run(api({ retries: 3 }), ["1"], { signal: controller.signal });

    expect(result).toMatchObject({ ok: false, error: { message: "Api 'Call' was cancelled." } });
    expect(seen).toHaveLength(1);
  });

  test("refuses a value that cannot be encoded, and matches allowed hosts like a URL", async () => {
    expect(code(await call()(api(), ["\ud800"]))).toBe("API_REQUEST_INVALID");
    const https = api({ baseUrl: "https://crm.invalid", path: "/x", params: [], maxCalls: 1, timeoutMs: 200 });
    expect(code(await call({ allowedHosts: ["CRM.invalid:443"] })(https, []))).not.toBe("API_HOST_NOT_ALLOWED");
  });

  test("asks before a write, and sends nothing on a no", async () => {
    const asked: string[] = [];
    const run = call({ confirm: async (_, request) => (asked.push(request.url), false) });

    await run(api(), ["1"]);
    const write = await run(api({ method: "DELETE" }), ["1"]);

    expect(code(write)).toBe("APPROVAL_DENIED");
    expect(asked).toHaveLength(1);
    expect(seen.map((request) => request.method)).toEqual(["GET"]);
  });

  test("records each call without its data", async () => {
    const records: unknown[] = [];
    await call({ onCall: (record) => records.push(record) })(api({ token: "tok-123456789" }), ["private-id"]);

    expect(records).toEqual([{ api: "Call", method: "GET", ok: true, status: 200, durationMs: expect.any(Number) }]);
  });

  test("reports a slow server as a timeout", async () => {
    answer = () => new Promise<Response>(() => {}) as unknown as Response;

    expect(code(await call()(api({ timeoutMs: 50 }), ["1"]))).toBe("TIMEOUT_ERROR");
  });

  test("withholds the token from agents and checks from the moment it is declared", () => {
    defineApi(api({ token: "tok-declared-987654" }));

    expect(withheldNames({ CRM_TOKEN: "tok-declared-987654" })).toEqual(["CRM_TOKEN"]);
  });
});
