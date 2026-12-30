import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { sensitive, sensitiveValues } from "../privacy/sensitive";
import { mockValueFromSchema } from "../engine/agents/mockValue";
import { createStores } from "./store";
import { unique } from "./unique";

const schema = z.object({
  id: z.string(),
  code: unique(z.number().nullish()),
  email: sensitive(z.string().nullish()),
  tags: sensitive(z.array(z.string()).nullish()),
});
const definition = { name: "O", provider: "sqlite" as const, schema, keep: 10, keyEnv: "STORE_KEY" };

test("absent optional values are kept, repeat nothing and are never sealed", () => {
  const workspace = mkdtempSync(join(tmpdir(), "sam-optional-"));
  const stores = createStores({ workspace, env: { STORE_KEY: "a-long-enough-test-key" } });
  try {
    expect(stores.run(definition, "append", { record: { id: "a" } }).ok).toBe(true);
    expect(stores.run(definition, "append", { record: { id: "b", code: null, email: null } }).ok).toBe(true);
    expect(stores.run(definition, "append", { record: { id: "c", code: 1, email: "ada@example.com", tags: ["vip"] } }).ok).toBe(true);
    expect(stores.run(definition, "append", { record: { id: "d", code: 1 } }).error?.code).toBe("STORE_DUPLICATE");
    expect(stores.run(definition, "latest", { where: { id: "c" } }).value).toMatchObject({ email: "ada@example.com", tags: ["vip"] });
    expect(stores.run(definition, "count").value).toBe(3);
  } finally {
    stores.close();
    rmSync(workspace, { recursive: true, force: true });
  }
});

test("an optional private value is still private, and mocks fill optional fields", () => {
  expect(sensitiveValues(schema, { id: "a", email: "ada@example.com", tags: ["vip"] }).map((found) => found.value)).toEqual(["ada@example.com", "vip"]);
  expect(schema.safeParse(mockValueFromSchema(schema)).success).toBe(true);
});
