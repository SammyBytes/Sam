import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cli = join(import.meta.dir, "../cli.ts");
const program = `schema Member { id: string, email: string sensitive, age: number }
store Members { provider: sqlite, schema: Member, keep: 10, encryption_key: env("STORE_KEY") }
flow main(id: string) {
  Members.append(id: id, email: "ada@example.com", age: 36)?
  return id
}
`;
const key = { STORE_KEY: "a-long-enough-test-key" };
let folder: string;

const sam = async (args: string[], env: Record<string, string> = key) => {
  const child = Bun.spawn([process.execPath, cli, ...args], { cwd: folder, env: { ...process.env, STORE_KEY: "", ...env }, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, errors, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { out: out.trim(), errors: errors.trim(), code };
};

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "sam-store-cli-"));
  await Bun.write(join(folder, "m.sb"), program);
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe("sam store", () => {
  test("lists, shows with private values hidden, and deletes", async () => {
    expect((await sam(["store", "list", "m.sb"])).out).toContain("empty");
    await sam(["run", "m.sb", "u1"]);
    await sam(["run", "m.sb", "u2"]);

    expect((await sam(["store", "list", "m.sb"], {})).out).toContain("2 of 10 records");
    expect((await sam(["store", "show", "m.sb", "Members", "--limit", "1"])).out).toBe('{"id":"u2","email":"***","age":36}');
    expect((await sam(["store", "export", "m.sb", "Members", "--reveal"])).out.split("\n")).toHaveLength(2);
    expect((await sam(["store", "show", "m.sb", "Members"], {})).errors).toContain("no key is set");

    expect((await sam(["store", "delete", "m.sb", "Members"])).errors).toContain("--yes");
    expect((await sam(["store", "delete", "m.sb", "Members", "--where", "id=u1", "--yes"])).out).toBe("Deleted 1 record(s).");
    // the way out when the key is lost
    expect((await sam(["store", "delete", "m.sb", "Members", "--yes"], {})).out).toBe("Deleted 1 record(s).");
    expect((await sam(["store", "list", "m.sb"])).out).toContain("0 of 10 records");
  }, 30_000);
});
