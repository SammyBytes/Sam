import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadServeConfig } from "@sam-lang/analysis";
import { Parser, tokenize } from "@sam-lang/compiler";
import { createHmac } from "node:crypto";
import type { Worker } from "./dispatcher";
import { canWrite, loadTriggers } from "./load";
import { openStore } from "./store";
import { startDue, startServer } from "./server";
import { samCommand, processWorker } from "./worker";

const SECRET = "claims-secret-value-123";
const FLOW = `agent A { runner: mock, workspace: "." }
schema R { text: string }
flow main(claimId: string, amount: number) { let r = use A<R>(claimId)  if (!r.ok) { return r }  return claimId }`;

let stop: (() => Promise<void>) | undefined;
afterEach(async () => {
  await stop?.();
  stop = undefined;
});

async function project(extra = "", files: Record<string, string> = {}, hook = "") {
  const dir = await mkdtemp(join(tmpdir(), "sam-server-"));
  const toml = `[serve]\nport = 0\n${extra}\n[[serve.webhook]]\npath = "/claims"\nfile = "claims.sb"\nsecret_env = "CLAIMS_SECRET"\n${hook}`;
  await Bun.write(join(dir, "sam.toml"), toml);
  for (const [name, content] of Object.entries({ "claims.sb": FLOW, ...files })) await Bun.write(join(dir, name), content);
  const config = await loadServeConfig(dir);
  return { dir, config, loaded: () => loadTriggers(config, { CLAIMS_SECRET: SECRET }) };
}

async function serve(worker?: Worker, extra = "", hook = "") {
  const made = await project(extra, {}, hook);
  const server = await startServer(made.config, await made.loaded(), worker);
  stop = () => server.stop();
  const post = (body: unknown, headers: Record<string, string> = {}, path = "/claims") =>
    fetch(`${server.url}${path}`, { method: "POST", headers: { authorization: `Bearer ${SECRET}`, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const status = async (id: string, secret = SECRET) => fetch(`${server.url}/runs/${id}`, { headers: { authorization: `Bearer ${secret}` } });
  return { ...made, server, post, status };
}

const done: Worker = async (record) => ({ exitCode: 0, result: record.args });
const EVENT = { claimId: "8841", amount: 5 };
const runId = async (response: Response) => ((await response.json()) as { run: string }).run;

describe("sam serve", () => {
  test("queues an event and reports its result to who holds the secret", async () => {
    const { post, status, server, dir } = await serve(done);

    const accepted = await post(EVENT);
    expect(accepted.status).toBe(202);
    const id = await runId(accepted);
    await server.dispatcher.idle();

    expect(await (await status(id)).json()).toMatchObject({ state: "done", result: ["8841", "5"] });
    expect((await status(id, "wrong-secret-value-000")).status).toBe(404);
    // Windows has no owner-only file mode
    if (process.platform !== "win32") expect((await stat(join(dir, ".sam", "serve", `${id}.json`))).mode & 0o777).toBe(0o600);
  });

  test("runs nothing without the secret or with a wrong body", async () => {
    let runs = 0;
    const { post, server } = await serve(async () => (runs++, { exitCode: 0, result: null }));

    expect((await post(EVENT, { authorization: "Bearer nope" })).status).toBe(401);
    for (const body of ["not json", [], { claimId: "1" }, { claimId: "1", amount: "5" }, { ...EVENT, extra: 1 }]) {
      expect((await post(body)).status).toBe(400);
    }
    expect((await post(EVENT, {}, "/other")).status).toBe(404);
    // Windows may close the connection while the body is still being sent: refused either way
    const tooBig = await post("x".repeat(1024 * 1024 + 1)).then((response) => response.status, () => 413);
    expect(tooBig).toBe(413);
    await server.dispatcher.idle();
    expect(runs).toBe(0);
  });

  test("starts one run per idempotency key, even when they arrive together", async () => {
    let runs = 0;
    const { post, server } = await serve(async () => (runs++, { exitCode: 0, result: null }));

    const ids = await Promise.all([1, 2, 3].map(async () => runId(await post(EVENT, { "idempotency-key": "k1" }))));
    await server.dispatcher.idle();

    expect(new Set(ids).size).toBe(1);
    expect(runs).toBe(1);
  });

  test("bounds the queue and the runs per day", async () => {
    const release = Promise.withResolvers<void>();
    const slow: Worker = async () => (await release.promise, { exitCode: 0, result: null });
    const { post } = await serve(slow, "queue_limit = 1", "max_runs_per_day = 3");

    const codes = [];
    for (let index = 0; index < 3; index++) codes.push((await post(EVENT)).status);
    release.resolve();

    expect(codes).toEqual([202, 202, 429]);
    await Bun.sleep(20);
    expect((await post(EVENT)).status).toBe(202);
    expect((await post(EVENT)).status).toBe(429);
  });

  test("after a restart keeps queued runs and never repeats an interrupted one", async () => {
    const hang: Worker = (_, signal) => new Promise((resolve) => signal.addEventListener("abort", () => resolve({ exitCode: 1, result: null })));
    const first = await serve(hang, 'shutdown_timeout = "0s"');
    const running = await runId(await first.post(EVENT));
    const queued = await runId(await first.post(EVENT));
    await first.server.stop();

    const ran: string[] = [];
    const second = await startServer(first.config, await first.loaded(), async (record) => (ran.push(record.id), { exitCode: 0, result: null }));
    stop = () => second.stop();
    await second.dispatcher.idle();

    expect(ran).toEqual([queued]);
    const records = await Bun.file(join(first.dir, ".sam", "serve", `${running}.json`)).json();
    expect(records.state).toBe("interrupted");
  });

  test("runs each event through a real `sam run`, without the webhook secret", async () => {
    process.env.CLAIMS_SECRET = SECRET;
    const cli = join(import.meta.dir, "../../cli.ts");
    const made = await project();
    const loaded = await made.loaded();
    const triggers = new Map([["/claims", loaded.routes.get("/claims")!.webhook]]);
    const work = processWorker(triggers, ["CLAIMS_SECRET"], made.dir, { command: samCommand(cli) });

    const outcome = await work({ id: "1", trigger: "/claims", state: "running", createdAt: 0, args: ["--not-a-flag", "5"] }, new AbortController().signal);
    delete process.env.CLAIMS_SECRET;

    expect(outcome).toMatchObject({ exitCode: 0, result: { result: "--not-a-flag" } });
  }, 30_000);

  test("refuses to start on a weak secret or a flow that writes without permission", async () => {
    const writes = `api Send(t: string) { method: "POST", base_url: "https://x.example", path: "/p", body: t }
      flow main(t: string) { let r = call Send(t)  return r }`;

    const weak = await project();
    await expect(loadTriggers(weak.config, { CLAIMS_SECRET: "short" })).rejects.toThrow("at least 16");
    await expect((await project("", { "claims.sb": writes })).loaded()).rejects.toThrow("allow_writes = true");
    await expect((await project("", { "claims.sb": writes }, "allow_writes = true")).loaded()).resolves.toBeDefined();
  });

  test("starts one run for a signed event, however often it is replayed", async () => {
    let runs = 0;
    const { server } = await serve(async () => (runs++, { exitCode: 0, result: null }), "", 'auth = "hmac-sha256"\nsignature_header = "x-signature"');
    const body = JSON.stringify(EVENT);
    const signature = createHmac("sha256", SECRET).update(body).digest("hex");

    for (const key of ["a", "b"]) {
      await fetch(`${server.url}/claims`, { method: "POST", headers: { "x-signature": signature, "idempotency-key": key }, body });
    }
    await server.dispatcher.idle();

    expect(runs).toBe(1);
  });

  test("keeps the daily count when retention is short, but drops the data", async () => {
    const { server, post, dir, status } = await serve(done, 'retention = "0s"', "max_runs_per_day = 1");
    const id = await runId(await post(EVENT));
    await server.dispatcher.idle();
    await (await openStore(dir)).prune(0);

    expect(await Bun.file(join(dir, ".sam", "serve", `${id}.json`)).json()).toMatchObject({ args: [] });
    expect((await post(EVENT)).status).toBe(429);
    expect((await status(id)).status).toBe(200);
  });

  test("treats an agent as able to write unless it is certainly read-only", () => {
    const writes = (agent: string) => canWrite(new Parser(tokenize(agent)).parse());

    for (const safe of ['runner: mock, workspace: "."', 'runner: claude, workspace: ".", permission_mode: "plan"']) {
      expect(writes(`agent A { ${safe} }`)).toBe(false);
    }
    for (const risky of ['runner: claude, workspace: "."', 'runner: opencode, workspace: "."', 'runner: claude, workspace: ".", permission_mode: "auto"']) {
      expect(writes(`agent A { ${risky} }`)).toBe(true);
    }
  });

  test("starts a due schedule once, skipping it while it is still going", async () => {
    const schedule = '[[serve.schedule]]\nname = "report"\ncron = "0 7 * * *"\nfile = "report.sb"';
    const release = Promise.withResolvers<void>();
    let runs = 0;
    const made = await project("", { "report.sb": "flow main() { return 1 }" }, schedule);
    const loaded = await made.loaded();
    const server = await startServer(made.config, loaded, async () => (runs++, await release.promise, { exitCode: 0, result: null }));
    stop = () => server.stop();

    for (const time of ["06:59", "07:00", "07:00"]) await startDue(loaded, server.dispatcher, new Date(`2026-12-25T${time}:00Z`));
    release.resolve();
    await server.dispatcher.idle();

    expect(runs).toBe(1);
  });
});
