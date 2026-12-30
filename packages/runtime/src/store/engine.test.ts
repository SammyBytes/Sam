import { sam$unique } from "./index";
import { describe, expect, test } from "bun:test";
import { z } from "zod";
import type { AuditEntry, AuditLog } from "../audit/log";
import { createRuntime } from "../engine";
import { sensitive } from "../privacy/sensitive";
import type { StorePolicy } from "./types";

const member = z.object({ id: z.string(), email: sensitive(z.string()) });
const members = { name: "Members", provider: "memory" as const, schema: member };

/** Runs one granted and one ordinary call, and returns what the run's record kept of them. */
async function run(storePolicy?: StorePolicy) {
  const entries: AuditEntry[] = [];
  const audit = { content: true, path: "", head: () => "", record: async (entry: AuditEntry) => void entries.push(entry) } as unknown as AuditLog;
  const runtime = createRuntime([{ name: "Writer", runner: "mock", workspace: "." } as never], [], { audit, storePolicy });
  await runtime.store(members, "append", { record: { id: "a", email: "ada@example.com" } });
  const granted = await runtime.useUnsafe("Writer", "Write to ada@example.com", { reads: ["Members.email"] });
  await runtime.useUnsafe("Writer", "Write to ada@example.com");
  runtime.dispose();
  return { granted, entries: entries.filter((entry) => entry.kind === "agent") };
}

describe("a granted call", () => {
  test("is recorded with the field it read, never the value", async () => {
    const { granted, entries } = await run();
    expect(granted.ok).toBe(true);
    expect(entries[0]!.reads).toEqual(["Members.email"]);
    expect(entries[1]!.reads).toBeUndefined();
    expect(JSON.stringify(entries)).not.toContain("ada@example.com");
    // the model did receive the value: the two prompts differ
    expect(entries[0]!.inputHash).not.toBe(entries[1]!.inputHash);
  });

  test("is not made when the project forbids grants", async () => {
    const { granted } = await run({ allowGrants: false });
    expect(granted.error?.code).toBe("DATA_PROTECTION_FAILED");
  });
});

test("values given to an operation that fails are hidden all the same", async () => {
  const entries: AuditEntry[] = [];
  const audit = { content: true, path: "", head: () => "", record: async (entry: AuditEntry) => void entries.push(entry) } as unknown as AuditLog;
  const runtime = createRuntime([{ name: "Writer", runner: "mock", workspace: "." } as never], [], { audit });
  const once = { ...members, schema: member.extend({ id: sam$unique(z.string()) }) };
  await runtime.store(once, "append", { record: { id: "a", email: "first@example.com" } });
  expect((await runtime.store(once, "append", { record: { id: "a", email: "refused@example.com" } })).ok).toBe(false);
  expect((await runtime.store(once, "latest", { where: { email: "unmatched@example.com" } })).ok).toBe(false);
  await runtime.useUnsafe("Writer", "refused@example.com unmatched@example.com");
  runtime.dispose();

  const sent = JSON.stringify(entries.filter((entry) => entry.kind === "agent"));
  expect(sent).toContain("<email_");
  expect(sent).not.toContain("@example.com");
});
