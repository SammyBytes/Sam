import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadServeConfig } from "@sam-lang/analysis";
import { loadTriggers } from "./serve/load";

const CLI = join(import.meta.dir, "../cli.ts");
const SECRET_VALUE = "value-that-must-not-be-printed";
const FLOW = `agent A { runner: mock, workspace: "." }
schema R { text: string }
flow main() { let r = use A<R>("ping")  return r }`;

let dir: string;
let marker: string;
let requests = 0;
let listener: ReturnType<typeof Bun.serve>;
let program: string;

const servers = () => `
mcp Local { command: "touch", args: ["${marker}"], env: ["LOCAL_KEY"], tools: [read_note, mut write_note] }
mcp Remote { url: "http://localhost:${listener.port}/mcp", token: env("REMOTE_TOKEN"), tools: [search_notes] }
`;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "sam-mcp-"));
  marker = join(dir, "server-started");
  listener = Bun.serve({ port: 0, fetch: () => new Response(String(++requests)) });
  program = join(dir, "program.sb");
  await Bun.write(program, `${servers()}${FLOW}`);
});

afterAll(async () => {
  await listener.stop(true);
  await rm(dir, { recursive: true, force: true });
});

async function sam(...args: string[]) {
  const proc = Bun.spawn({
    cmd: [process.execPath, CLI, ...args],
    cwd: dir,
    env: { ...process.env, LOCAL_KEY: SECRET_VALUE, REMOTE_TOKEN: SECRET_VALUE },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { stdout, output: `${stdout}${stderr}`, exitCode };
}

function expectNothingStarted() {
  expect(existsSync(marker)).toBe(false);
  expect(requests).toBe(0);
}

describe("sam with mcp", () => {
  test("check accepts a valid program", async () => {
    const result = await sam("check", program);

    expect(result.exitCode, result.output).toBe(0);
    expectNothingStarted();
  });

  test("plan lists servers, tools and variable names, without values", async () => {
    const { stdout, output, exitCode } = await sam("plan", program);

    expect(exitCode, output).toBe(0);
    for (const text of ["Local", "touch", "Remote", `http://localhost:${listener.port}/mcp`]) {
      expect(stdout).toContain(text);
    }
    for (const text of ["LOCAL_KEY", "REMOTE_TOKEN", "read_note", "write_note", "search_notes"]) {
      expect(stdout).toContain(text);
    }
    expect(stdout).toMatch(/mut\)?\s*write_note|write_note\s*[[(]?mut/);
    expect(stdout).not.toMatch(/mut\)?\s*(read|search)_note|(read|search)_notes?\s*[[(]mut/);
    expect(output).not.toContain(SECRET_VALUE);
    expectNothingStarted();
  });

  test("compile keeps the variable names, not their values, and starts nothing", async () => {
    const { stdout, output, exitCode } = await sam("compile", program);

    expect(exitCode, output).toBe(0);
    expect(stdout).toContain("REMOTE_TOKEN");
    expect(output).not.toContain(SECRET_VALUE);
    expectNothingStarted();
  });

  test("a flow that calls no tool starts no server", async () => {
    const result = await sam("run", program);

    expect(result.exitCode, result.output).toBe(0);
    expectNothingStarted();
  });

  test("an agent cannot use a tool yet", async () => {
    const file = join(dir, "agent.sb");
    await Bun.write(file, `${servers()}agent B { runner: claude, workspace: ".", capabilities: [Local.read_note] }\nflow main() { return "" }`);

    const result = await sam("run", file);

    expect(result.exitCode).not.toBe(0);
    expect(result.output).toContain("Agents cannot use MCP tools yet");
    expectNothingStarted();
  });

  test("serve needs allow_writes for a program that declares a tool that writes", async () => {
    const toml = '[serve]\nport = 0\n[[serve.webhook]]\npath = "/hook"\nfile = "program.sb"\nsecret_env = "HOOK_SECRET"\n';
    await Bun.write(join(dir, "sam.toml"), toml);
    const config = await loadServeConfig(dir);

    await expect(loadTriggers(config, { HOOK_SECRET: "a-secret-long-enough" })).rejects.toThrow("allow_writes");
    expectNothingStarted();
  });
});
