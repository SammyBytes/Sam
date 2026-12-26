// The written `.sb`, run by the real `sam` against a server on this computer.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { insert } from "../core/compose";
import { readEvent, type RunEvent } from "../core/events";
import { patch } from "../core/graph";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";
import { field } from "../core/schema";
import type { Flow } from "../core/types";
import { setLanguage } from "../menu/i18n";
import { follow } from "../state/execution";
import { addApi, input, one, workshop } from "./api-fixtures.test";

setLanguage("en");

type Seen = { method: string; path: string; body: string; headers: Headers };
let seen: Seen[] = [];
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const url = new URL(request.url);
    seen.push({ method: request.method, path: url.pathname + url.search, body: await request.text(), headers: request.headers });
    return url.pathname === "/fail" ? new Response("broken", { status: 500 }) : Response.json({ city: "Lima", count: 3, tags: ["a", "b"] });
  },
});
const at = (path: string) => `http://127.0.0.1:${server.port}${path}`;

const shop = workshop();
beforeEach(() => void (seen = []));
afterAll(() => {
  void server.stop(true);
  shop.remove();
});

async function run(flow: Flow, env: Record<string, string> = {}, mock = false): Promise<RunEvent[]> {
  const done = await shop.sam(toSb(flow, { mock }), (path) => ["run", path, "ana", "--events-verbose", "--no-stdin"], env);
  return done.out.split("\n").flatMap((line) => readEvent(line) ?? []);
}

const ending = (events: RunEvent[]) => events.find((e) => e.type === "run:end") as Extract<RunEvent, { type: "run:end" }>;

/** Typed text may arrive as it is or as a JSON string. */
const textOf = (body: string) => (body.startsWith('"') ? (JSON.parse(body) as string) : body);

describe("what the server receives", () => {
  test("GET sends the path with its data and no body", async () => {
    const events = await run(one({ url: at(`/users/${input()}?q=${input()}&x=1`) }).flow);
    expect(ending(events).ok).toBe(true);
    expect(seen.map((s) => [s.method, s.path, s.body])).toEqual([["GET", "/users/ana?q=ana&x=1", ""]]);
    expect(seen[0]!.headers.get("authorization")).toBeNull();
  });

  test.each(["POST", "PUT", "PATCH", "DELETE"] as const)("%s sends the chosen method and body", async (method) => {
    await run(one({ method, url: at("/u"), body: { ref: input().slice(1, -1) } }).flow);
    expect(seen.map((s) => [s.method, s.path, textOf(s.body)])).toEqual([[method, "/u", "ana"]]);
  });

  test("typed body text arrives as it was typed", async () => {
    const text = 'say "hi" \\ `tick` ${env("PATH")}\n\tend';
    await run(one({ method: "POST", url: at("/u"), body: { text } }).flow);
    expect(textOf(seen[0]!.body)).toBe(text);
  });

  test("the no-cost version makes no call", async () => {
    await run(one({ url: at("/u") }).flow, {}, true);
    expect(seen).toEqual([]);
  });
});

describe("the key", () => {
  const env = { STUDIO_API_CRM: "secret-value-123" };

  test("goes as a bearer token without a header name", async () => {
    const flow = one({ url: at("/k"), key: "STUDIO_API_CRM" }).flow;
    await run(flow, env);
    expect(seen[0]!.headers.get("authorization")).toBe("Bearer secret-value-123");
    expect(toSb(flow)).toContain('env("STUDIO_API_CRM")');
    expect(toSb(flow)).not.toContain("secret-value-123");
  });

  test("goes raw in the named header", async () => {
    await run(one({ url: at("/k"), key: "STUDIO_API_CRM", header: "X-Api-Key" }).flow, env);
    expect(seen[0]!.headers.get("x-api-key")).toBe("secret-value-123");
    expect(seen[0]!.headers.get("authorization")).toBeNull();
  });
});

const fields = () => [field("city", "string"), field("count", "number"), field("tags", "string", { list: true })];

describe("after the call", () => {
  test("later cards receive each answer field", async () => {
    const first = addApi(emptyFlow(), "Uno", { url: at("/one") }, fields());
    const second = addApi(first.flow, "Dos", { method: "POST", url: at("/two/{Uno.city}/{Uno.count}"), body: { ref: "Uno.tags" } }, [], first.id);
    const end = insert(second.flow, "end", { x: 600, y: 0 }, { id: second.id, out: "next" });
    const events = await run(patch(end.flow, end.id, { result: "Uno.city" }));
    expect(seen[1]!.path).toBe("/two/Lima/3");
    expect(JSON.parse(seen[1]!.body)).toEqual(["a", "b"]);
    expect(JSON.stringify(ending(events).result)).toContain("Lima");
  });

  test("a failed call ends the flow with its error, shown on its card", async () => {
    const first = addApi(emptyFlow(), "Uno", { url: at("/fail") });
    const flow = addApi(first.flow, "Dos", { url: at("/never") }, [], first.id).flow;
    const events = await run(flow);
    expect(ending(events).ok).toBe(false);
    expect(seen.map((s) => s.path)).not.toContain("/never");

    const apply = follow(flow);
    let log: Parameters<typeof apply>[1] = { entries: [], wires: [], cost: 0 };
    for (const event of events) log = { ...log, ...apply(event, log) };
    expect(log.entries.map((e) => [e.name, e.state])).toEqual([["Uno", "done"]]);
    expect(log.entries[0]!.answer[0]!.label).toBe("error");
  });
});
