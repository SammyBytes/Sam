import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { envApi } from "./env-api";

const dir = mkdtempSync(join(tmpdir(), "sam-env-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const file = join(dir, ".env");
const api = envApi({ file, port: 1430, inherited: new Set(["SHELL_API_KEY"]) });
const url = "http://localhost:1430/api/env";
const post = (body: unknown, headers: Record<string, string> = { host: "localhost:1430", origin: "http://localhost:1430" }) =>
  api.POST(new Request(url, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }));
const get = (names: string, host = "localhost:1430") => api.GET(new Request(`${url}?names=${names}`, { headers: { host } }));

describe("saving keys", () => {
  test("another host or origin is refused", async () => {
    expect((await post({ name: "A_API_KEY", value: "x" }, { host: "evil.test", origin: "http://evil.test" })).status).toBe(403);
    expect((await post({ name: "A_API_KEY", value: "x" }, { host: "localhost:1430", origin: "http://evil.test" })).status).toBe(403);
    expect((await get("A_API_KEY", "evil.test")).status).toBe(403);
    expect(await Bun.file(file).exists()).toBe(false);
  });

  test("only key-like names and one-line values are saved", async () => {
    expect((await post({ name: "PATH", value: "/tmp" })).status).toBe(400);
    expect((await post({ name: "A_API_KEY", value: "x'\nPATH=y" })).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
  });

  test("a saved key is private and its value is never sent back", async () => {
    expect((await post({ name: "OPENAI_API_KEY", value: "sk-first" })).status).toBe(204);
    expect((await post({ name: "OPENAI_API_KEY", value: "sk-second" })).status).toBe(204);
    expect(await Bun.file(file).text()).toBe("OPENAI_API_KEY='sk-second'\n");
    if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
    const body = await (await get("OPENAI_API_KEY,SHELL_API_KEY,MISSING_API_KEY")).text();
    expect(JSON.parse(body).set).toEqual({ OPENAI_API_KEY: "file", SHELL_API_KEY: "env" });
    expect(body).not.toContain("sk-second");
  });
});
