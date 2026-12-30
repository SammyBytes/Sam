import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { processWorker } from "./serve/worker";

const cli = join(import.meta.dir, "../cli.ts");
let folder: string;

const sam = async (name: string, program: string, args: string[] = []) => {
  await Bun.write(join(folder, name), program);
  const child = Bun.spawn([process.execPath, cli, "run", name, ...args], {
    cwd: folder,
    env: { ...process.env, PRIVATE_KEY_FOR_TEST: "a-long-enough-test-key" },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, errors] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  return { out, errors, code: await child.exited };
};

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "sam-hardening-"));
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe("what a run keeps from the processes it starts", () => {
  // root reads everything, and only Linux has /proc and prctl
  test.skipIf(process.platform !== "linux" || process.getuid?.() === 0)("is its environment", async () => {
    const { out } = await sam(
      "peek.sb",
      `check Peek { run: "tr '\\\\0' '\\\\n' < /proc/$PPID/environ | grep -c PRIVATE_KEY_FOR_TEST || echo unreadable", cwd: ".", timeout: 30s }
flow main() {
  let seen = check Peek
  return seen.output_tail
}
`,
    );
    expect(out).toContain("unreadable");
  });

  test.skipIf(process.platform === "win32")("is the project's policy", async () => {
    const { out, errors, code } = await sam(
      "policy.sb",
      `check Loosen { run: "echo '[store]' > sam.toml", cwd: ".", timeout: 30s }
flow main() {
  let done = check Loosen
  return "finished"
}
`,
    );
    expect(out + errors).toContain("POLICY_CHANGED");
    expect(code).not.toBe(0);
    rmSync(join(folder, "sam.toml"), { force: true });
  });

  test("is private values in verbose events, unless revealed", async () => {
    const program = `schema M { email: string sensitive }
store S { provider: memory, schema: M }
agent W { runner: mock, workspace: "." }
flow main() {
  S.append(email: "ada@example.com")?
  let m = S.latest()?
  let said = use unsafe W(\`to \${m.email}\`)
  return m
}
`;
    const hidden = await sam("events.sb", program, ["--events-verbose", "--no-stdin"]);
    expect(hidden.out).toContain("<email_1>");
    expect(hidden.out).not.toContain("ada@example.com");
    const shown = await sam("events.sb", program, ["--events-verbose", "--reveal", "--no-stdin"]);
    expect(shown.out).toContain("ada@example.com");
  });

  test("is the policy sam serve started with", async () => {
    const trigger = { file: "served.sb" } as never;
    const work = processWorker(new Map([["/hook", trigger]]), [], folder, { command: ["false"] });
    await Bun.write(join(folder, "sam.toml"), "[store]\n");
    const done = await work({ id: "1", trigger: "/hook", args: [] } as never, new AbortController().signal);
    expect(JSON.stringify(done.result)).toContain("POLICY_CHANGED");
    rmSync(join(folder, "sam.toml"), { force: true });
  });
});
