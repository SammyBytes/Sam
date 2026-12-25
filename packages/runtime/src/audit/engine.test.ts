import { afterAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import { createRuntime } from "../engine";
import { sensitive } from "../privacy/sensitive";
import { createAuditLog } from "./log";

const server = Bun.serve({
  port: 0,
  fetch: () => Response.json({ choices: [{ message: { content: JSON.stringify({ account: "DO-4455-99", note: "Ana called" }) } }] }),
});
afterAll(() => server.stop(true));

async function run(content: boolean) {
  const lines: string[] = [];
  const sam = createRuntime([{ name: "A", provider: "P", model: "m" }], [{ name: "P", protocol: "openai-compatible", baseUrl: `http://127.0.0.1:${server.port}`, apiKey: "key-for-test-only" }], {
    audit: createAuditLog(async (line) => void lines.push(line), "r", content),
    protector: async (text) => ({ text: text.replaceAll("Ana", "<name_1>"), replacements: text.includes("Ana") ? { "<name_1>": "Ana" } : {} }),
  });
  await sam.use("A", "Ana asks", z.object({ account: sensitive(z.string()), note: z.string() }));
  sam.dispose();
  return lines.join("");
}

describe("what the record stores", () => {
  test("only hashes unless content is asked for", async () => {
    const text = await run(false);

    for (const secret of ["DO-4455-99", "Ana"]) expect(text).not.toContain(secret);
    expect(text).toContain('"outputHash"');
  });

  test("protects stored content, including values first seen in the answer", async () => {
    const text = await run(true);

    for (const secret of ["DO-4455-99", "Ana"]) expect(text).not.toContain(secret);
    expect(text).toContain("<account_1>");
    expect(text).toContain("<name_1> called");
  });
});
