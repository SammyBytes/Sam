import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { sensitive } from "../privacy/sensitive";
import { createStores } from "./store";
import type { StoreDefinition } from "./types";
import { unique } from "./unique";

let workspace: string;
beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "sam-index-"));
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const on = <T>(work: (stores: ReturnType<typeof createStores>) => T): T => {
  const stores = createStores({ workspace, env: { STORE_KEY: "a-long-enough-test-key" } });
  try {
    return work(stores);
  } finally {
    stores.close();
  }
};
const rows = (sql: string) => {
  const db = new Database(join(workspace, ".sam/store/S.db"));
  try {
    return db.query(sql).all();
  } finally {
    db.close();
  }
};

const email = sensitive(unique(z.string()));
const definition: StoreDefinition = { name: "S", provider: "sqlite", schema: z.object({ id: z.string(), email }), keep: 2, keyEnv: "STORE_KEY" };
const add = (value: string, store = definition) => on((stores) => stores.run(store, "append", { record: { id: value, email: value } }));

test("the index of an encrypted field holds no value, and follows what is kept", () => {
  expect(add("a@x.com").ok).toBe(true);
  expect(add("a@x.com").error?.code).toBe("STORE_DUPLICATE");
  expect(add("b@x.com").ok).toBe(true);
  expect(add("c@x.com").ok).toBe(true);
  expect(JSON.stringify(rows("SELECT key FROM keys"))).not.toContain("x.com");
  expect(rows("SELECT key FROM keys")).toHaveLength(2);
  // the dropped one may come back
  expect(add("a@x.com").ok).toBe(true);
  on((stores) => stores.remove(definition, { id: "a@x.com" }));
  expect(add("a@x.com").ok).toBe(true);
});

test("a field marked unique later is indexed from what is kept", () => {
  const plain = { ...definition, schema: z.object({ id: z.string(), email: sensitive(z.string()) }) };
  expect(add("a@x.com", plain).ok).toBe(true);
  expect(add("a@x.com").error?.code).toBe("STORE_DUPLICATE");
});

test("another program's database is left as it is", () => {
  mkdirSync(join(workspace, "data"));
  const file = join(workspace, "data/app.db");
  const db = new Database(file);
  db.exec("CREATE TABLE users (id INTEGER)");
  db.close();
  const before = statSync(file).mode;
  const result = on((stores) => stores.run({ ...definition, path: "data/app.db" }, "count"));
  expect(result.ok).toBe(false);
  expect(statSync(file).mode).toBe(before);
  const after = new Database(file);
  expect(after.query("SELECT name FROM sqlite_master").all()).toEqual([{ name: "users" }]);
  after.close();
});

test("a value kept twice before `unique` stays taken while one is left", () => {
  const before = { ...definition, keep: 9, schema: z.object({ id: z.string(), email: sensitive(z.string()) }) };
  expect(add("a@x.com", before).ok).toBe(true);
  expect(add("a@x.com", before).ok).toBe(true);
  expect(add("a@x.com", { ...definition, keep: 2 }).error?.code).toBe("STORE_DUPLICATE");
  // trims the older of the two
  expect(add("b@x.com", { ...definition, keep: 2 }).ok).toBe(true);
  expect(add("a@x.com", { ...definition, keep: 9 }).error?.code).toBe("STORE_DUPLICATE");
});

test.each([
  ["a short file", (file: string) => writeFileSync(file, "x")],
  [
    "a database with only a meta table",
    (file: string) => {
      const db = new Database(file);
      db.exec("CREATE TABLE meta (key TEXT, value TEXT)");
      db.close();
    },
  ],
])("%s is left as it is", (_, make) => {
  const file = join(workspace, "other.db");
  make(file);
  const before = readFileSync(file);
  expect(on((stores) => stores.run({ ...definition, path: "other.db" }, "count")).ok).toBe(false);
  expect(readFileSync(file).equals(before)).toBe(true);
});

test("a new file shrinks as records are dropped", () => {
  add("a@x.com");
  expect(rows("PRAGMA auto_vacuum")).toEqual([{ auto_vacuum: 2 }]);
});
