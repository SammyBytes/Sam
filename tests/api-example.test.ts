/** `examples/api`, run for real: its server, its flow and the real CLI. */
import { afterEach, describe, expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../examples/api/server";

const EXAMPLE = join(import.meta.dir, "../examples/api");
const FLOW = join(EXAMPLE, "reminder.sb");
const CLI = join(import.meta.dir, "../packages/cli/src/cli.ts");
const WEBHOOK = "webhook-secret-value-123";
const PERSON = "approver-secret-value-456";
const MEMBER_PATH = "/members/m-1";
const REMINDERS_PATH = "/members/m-1/reminders";
const README_DRY_RUN = "bun run sam run examples/api/reminder.sb --dry-run";

type Env = Record<string, string>;
type Server = Awaited<ReturnType<typeof serve>>;

interface Member {
  id: string;
  name: string;
  email: string;
}

interface Envelope {
  result: { ok: boolean; value?: { id: string; sentTo: string }; error?: { code: string } };
}

interface RunRecord {
  exitCode?: number;
  result: Envelope;
}

interface Question {
  id: string;
  message: string;
  data: string;
}

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function serve() {
  const token = crypto.randomUUID();
  const log: string[] = [];
  const server = await startServer({ token, port: 0, log: (line: string) => void log.push(line) });
  cleanups.push(() => server.stop());
  return { ...server, token, log, url: new URL(server.url).origin };
}

function request(server: Server, path: string, token?: string, body?: unknown): Promise<Response> {
  return fetch(`${server.url}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function readMember(server: Server): Promise<Member> {
  return (await (await request(server, MEMBER_PATH, server.token)).json()) as Member;
}

/** A copy of the example whose `sam.toml` allows the port the server really got. */
async function copyExample(server: Server): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "sam-api-example-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true }));
  await cp(EXAMPLE, dir, { recursive: true });
  const toml = join(dir, "sam.toml");
  await Bun.write(toml, (await Bun.file(toml).text()).replaceAll("4180", new URL(server.url).port));
  return dir;
}

const clientEnv = (server: Server, url = server.url): Env => ({ API_URL: url, API_TOKEN: server.token });

function spawnSam(args: string[], env: Env) {
  const child = Bun.spawn([process.execPath, CLI, ...args], {
    env: { ...process.env, ...env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  cleanups.push(async () => {
    child.kill();
    await child.exited;
  });
  return child;
}

async function sam(args: string[], env: Env = {}) {
  const child = spawnSam(args, env);
  const [code, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  return { code, stdout, stderr };
}

async function runFlow(dir: string, env: Env, ...flags: string[]) {
  const { code, stdout, stderr } = await sam(["run", join(dir, "reminder.sb"), "--json", ...flags], env);
  if (!stdout) throw new Error(`sam run printed nothing: ${stderr}`);
  return { code, envelope: JSON.parse(stdout) as Envelope };
}

async function addServeConfig(dir: string): Promise<void> {
  const toml = join(dir, "sam.toml");
  const config = `
[serve]
port = 0
[serve.approval]
secret_env = "PERSON_SECRET"
timeout = "60s"
[[serve.webhook]]
path = "/reminder"
file = "reminder.sb"
secret_env = "REMINDER_SECRET"
allow_writes = true
`;
  await Bun.write(toml, `${await Bun.file(toml).text()}${config}`);
}

/** Reads stderr up to the address, then keeps draining it so the child never blocks. */
async function listeningUrl(stderr: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stderr.getReader();
  const decoder = new TextDecoder();
  let seen = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) throw new Error(`sam serve ended: ${seen}`);
    seen += decoder.decode(value, { stream: true });
    const url = seen.match(/listening on (\S+)\n/)?.[1];
    if (!url) continue;
    void drain(reader);
    return url;
  }
}

async function drain(reader: { read(): Promise<{ done: boolean }> }): Promise<void> {
  while (!(await reader.read()).done);
}

async function until<T>(what: string, read: () => Promise<T | undefined>): Promise<T> {
  for (let tries = 0; tries < 400; tries++) {
    const found = await read();
    if (found !== undefined) return found;
    await Bun.sleep(25);
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function startSamServe(server: Server) {
  const dir = await copyExample(server);
  await addServeConfig(dir);
  const child = spawnSam(["serve", dir], { ...clientEnv(server), REMINDER_SECRET: WEBHOOK, PERSON_SECRET: PERSON });
  const url = await listeningUrl(child.stderr);

  const call = async <T>(path: string, secret: string, body?: unknown): Promise<T> => {
    const response = await fetch(`${url}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: `Bearer ${secret}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return (await response.json()) as T;
  };
  const trigger = async () => (await call<{ run: string }>("/reminder", WEBHOOK, {})).run;
  const question = () => until("a question", async () => (await call<{ approvals: Question[] }>("/approvals", PERSON)).approvals[0]);
  const answer = (id: string, approved: boolean) => call(`/approvals/${id}`, PERSON, { approved });
  const finished = (run: string) =>
    until("the run to finish", async () => {
      const record = await call<RunRecord>(`/runs/${run}`, WEBHOOK);
      return record.exitCode === undefined || record.exitCode === null ? undefined : record;
    });
  return { trigger, question, answer, finished };
}

describe("examples/api: its files", () => {
  test.each(["server.ts", "reminder.sb", "sam.toml", "README.md"])("contains %s", async (name) => {
    expect(await Bun.file(join(EXAMPLE, name)).exists()).toBe(true);
  });

  test.each([["check"], ["fmt", "--check"]])("passes `sam %s`", async (...command) => {
    expect((await sam([...command, FLOW])).code).toBe(0);
  }, 30_000);

  test("needs no model and no check command", async () => {
    expect(await Bun.file(FLOW).text()).not.toMatch(/^\s*(export\s+)?(agent|check)\s/m);
  });

  test("marks a field sensitive and takes its token only from the environment", async () => {
    const source = await Bun.file(FLOW).text();
    const tokens = source.match(/\btoken:.*$/gm) ?? [];

    expect(source).toMatch(/:\s*string\s+sensitive\b/);
    expect(tokens.length).toBeGreaterThan(0);
    for (const line of tokens) expect(line).toMatch(/^token:\s*env\("API_TOKEN"\),?$/);
  });
});

describe("examples/api: the server", () => {
  test("listens on the loopback address only", async () => {
    expect(new URL((await serve()).url).hostname).toBe("127.0.0.1");
  });

  test.each([undefined, "wrong-token"])("answers 401 to token %p and changes nothing", async (token) => {
    const server = await serve();
    const reminder = { id: "m-1", name: "Intruder", email: "intruder@example.com" };

    expect((await request(server, MEMBER_PATH, token)).status).toBe(401);
    expect((await request(server, REMINDERS_PATH, token, reminder)).status).toBe(401);
    expect(server.reminders).toEqual([]);
  });

  test("serves a made-up member", async () => {
    const member = await readMember(await serve());

    expect(member).toMatchObject({ id: "m-1", name: expect.any(String) });
    expect(member.email).toEndWith("@example.com");
  });

  test("stores a valid reminder and says where it went", async () => {
    const server = await serve();
    const member = await readMember(server);
    const response = await request(server, REMINDERS_PATH, server.token, member);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: expect.any(String), sentTo: member.email });
    expect(server.reminders).toEqual([member]);
  });

  test.each([
    ["a missing field", { id: "m-1", name: "Ana" }],
    ["a field that is not a string", { id: "m-1", name: "Ana", email: 7 }],
    ["another member's id", { id: "m-2", name: "Ana", email: "ana@example.com" }],
  ])("answers 400 to %s and stores nothing", async (_, body) => {
    const server = await serve();

    expect((await request(server, REMINDERS_PATH, server.token, body)).status).toBe(400);
    expect(server.reminders).toEqual([]);
  });

  test("answers 404 to an unknown path", async () => {
    const server = await serve();

    expect((await request(server, "/nothing", server.token)).status).toBe(404);
  });

  test("logs only the method, path and status", async () => {
    const server = await serve();
    await request(server, REMINDERS_PATH, server.token, await readMember(server));

    expect(server.log).toEqual([`GET ${MEMBER_PATH} 200`, `POST ${REMINDERS_PATH} 201`]);
  });
});

describe("examples/api: the flow against the running server", () => {
  test("reads, then sends nothing when nobody can answer", async () => {
    const server = await serve();
    const { code, envelope } = await runFlow(await copyExample(server), clientEnv(server));

    expect(envelope.result.error?.code).toBe("APPROVAL_DENIED");
    expect(code).not.toBe(0);
    expect(server.log).toEqual([`GET ${MEMBER_PATH} 200`]);
    expect(server.reminders).toEqual([]);
  }, 30_000);

  test("sends exactly the member it read once `sam serve` gets a yes", async () => {
    const server = await serve();
    const { trigger, question, answer, finished } = await startSamServe(server);
    const run = await trigger();
    const asked = await question();
    expect(server.log).toEqual([`GET ${MEMBER_PATH} 200`]);
    const member = await readMember(server);

    expect(asked.message).toContain("Api 'SendReminder' wants to POST");
    expect(JSON.parse(asked.data)).toEqual({ url: `${server.url}${REMINDERS_PATH}`, body: member });
    await answer(asked.id, true);
    const record = await finished(run);

    expect(record.exitCode).toBe(0);
    expect(record.result.result).toMatchObject({ ok: true, value: { sentTo: member.email } });
    expect(server.reminders).toEqual([member]);
    expect(server.log.filter((line) => line.startsWith("POST"))).toEqual([`POST ${REMINDERS_PATH} 201`]);
  }, 60_000);

  test("sends nothing once `sam serve` gets a no", async () => {
    const server = await serve();
    const { trigger, question, answer, finished } = await startSamServe(server);
    const run = await trigger();
    await answer((await question()).id, false);
    const record = await finished(run);

    expect(record.exitCode).not.toBe(0);
    expect(record.result.result.error?.code).toBe("APPROVAL_DENIED");
    expect(server.log).toEqual([`GET ${MEMBER_PATH} 200`]);
    expect(server.reminders).toEqual([]);
  }, 60_000);

  test("sends no request to a host outside allowed_hosts", async () => {
    const allowed = await serve();
    const other = await serve();
    const { code, envelope } = await runFlow(await copyExample(allowed), clientEnv(allowed, other.url));

    expect(envelope.result.error?.code).toBe("API_HOST_NOT_ALLOWED");
    expect(code).not.toBe(0);
    expect(other.log).toEqual([]);
  }, 30_000);
});

describe("examples/api: dry runs", () => {
  test("the README's command completes and sends nothing", async () => {
    const server = await serve();
    expect(await Bun.file(join(EXAMPLE, "README.md")).text()).toContain(README_DRY_RUN);
    const dir = await copyExample(server);
    const { code } = await sam(["run", join(dir, "reminder.sb"), "--dry-run"], clientEnv(server));

    expect(code).toBe(0);
    expect(server.log).toEqual([]);
  }, 30_000);

  test("a failing SendReminder is reported and nothing is sent", async () => {
    const server = await serve();
    const flags = ["--dry-run", "--dry-run-api", "SendReminder:fail"];
    const { code, envelope } = await runFlow(await copyExample(server), clientEnv(server), ...flags);

    expect(envelope.result.ok).toBe(false);
    expect(code).not.toBe(0);
    expect(server.log).toEqual([]);
  }, 30_000);
});
