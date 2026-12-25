/** `approve` under `sam serve`: a real `sam run` waits, a person answers. */
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadServeConfig } from "@sam-lang/analysis";
import type { PendingApproval } from "./approvals";
import { loadTriggers } from "./load";
import { startServer } from "./server";

const WEBHOOK = "claims-secret-value-123";
const PERSON = "approver-secret-value-456";
const CLI = join(import.meta.dir, "../../cli.ts");
const FLOW = `flow main(amount: number) { let ok = approve "Pay?" (amount)  return ok }`;

let stop: (() => Promise<void>) | undefined;
afterEach(async () => {
  await stop?.();
  stop = undefined;
});

async function start(timeout = "60s") {
  const dir = await mkdtemp(join(tmpdir(), "sam-approval-"));
  const toml = `[serve]\nport = 0\n[serve.approval]\nsecret_env = "PERSON_SECRET"\ntimeout = "${timeout}"\n[[serve.webhook]]\npath = "/claims"\nfile = "claims.sb"\nsecret_env = "CLAIMS_SECRET"\n`;
  await Bun.write(join(dir, "sam.toml"), toml);
  await Bun.write(join(dir, "claims.sb"), FLOW);
  const config = await loadServeConfig(dir);
  const server = await startServer(config, await loadTriggers(config, { CLAIMS_SECRET: WEBHOOK, PERSON_SECRET: PERSON }), undefined, [process.execPath, CLI]);
  stop = () => server.stop();

  const call = (path: string, secret: string, body?: unknown) =>
    fetch(`${server.url}${path}`, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${secret}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const send = async () => ((await (await call("/claims", WEBHOOK, { amount: 900 })).json()) as { run: string }).run;
  const pending = async () => ((await (await call("/approvals", PERSON)).json()) as { approvals: PendingApproval[] }).approvals;
  const waiting = async () => {
    for (let tries = 0; tries < 400; tries++) {
      const [first] = await pending();
      if (first) return first;
      await Bun.sleep(25);
    }
    throw new Error("nothing asked");
  };
  const finished = async (run: string) => {
    await server.dispatcher.idle();
    return (await (await call(`/runs/${run}`, WEBHOOK)).json()) as { state: string; exitCode: number; result: unknown };
  };
  return { dir, server, call, send, pending, waiting, finished };
}

describe("approve under sam serve", () => {
  test.each([true, false])("waits for the person, who answers %p", async (approved) => {
    const { call, send, waiting, finished } = await start();
    const run = await send();
    const question = await waiting();

    expect(question).toMatchObject({ run, trigger: "/claims", message: "Pay?", data: "900" });
    expect((await call(`/approvals/${question.id}`, PERSON, { approved })).status).toBe(200);
    const record = await finished(run);
    expect(record.exitCode === 0).toBe(approved);
    expect(JSON.stringify(record.result)).toContain(approved ? "900" : "APPROVAL_DENIED");
  }, 30_000);

  test("denies by itself when nobody answers in time", async () => {
    const { send, finished } = await start("1s");
    const run = await send();

    expect(JSON.stringify((await finished(run)).result)).toContain("APPROVAL_DENIED");
  }, 30_000);

  test("gives nothing to whoever only holds the webhook secret", async () => {
    const { call, send, waiting } = await start();
    await send();
    const question = await waiting();

    expect((await call("/approvals", WEBHOOK)).status).toBe(404);
    expect((await call(`/approvals/${question.id}`, WEBHOOK, { approved: true })).status).toBe(404);
    expect((await call(`/approvals/${question.id}`, PERSON, { approved: "yes" })).status).toBe(400);
    await call(`/approvals/${question.id}`, PERSON, { approved: false });
  }, 30_000);

  test("is answered from the terminal with `sam approve`", async () => {
    const { dir, server, send, waiting, finished } = await start();
    const run = await send();
    const question = await waiting();
    // the command reads the port from sam.toml
    const toml = join(dir, "sam.toml");
    await Bun.write(toml, (await Bun.file(toml).text()).replace("port = 0", `port = ${new URL(server.url).port}`));
    const sam = async (...args: string[]) => {
      const child = Bun.spawn([process.execPath, CLI, ...args, dir], { env: { ...process.env, PERSON_SECRET: PERSON }, stdout: "pipe", stderr: "pipe" });
      return { code: await child.exited, out: await new Response(child.stdout).text() };
    };

    expect((await sam("approvals")).out).toContain("/claims: Pay?");
    expect(await sam("approve", question.id)).toEqual({ code: 0, out: "Approved.\n" });
    expect((await finished(run)).exitCode).toBe(0);
  }, 60_000);

  test("denies what is waiting when the server stops", async () => {
    const { server, send, waiting } = await start();
    await send();
    await waiting();
    await server.stop();
    stop = undefined;

    expect(server.dispatcher.busy("/claims")).toBe(false);
  }, 30_000);
});
