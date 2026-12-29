import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { createStores } from "./store";
import type { StoreDefinition } from "./types";

const schema = z.object({ id: z.string(), ok: z.boolean() });
let workspace: string;

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "sam-store-"));
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const define = (extra: Partial<StoreDefinition> = {}): StoreDefinition => ({ name: "Runs", provider: "sqlite", schema, keep: 100, ...extra });

describe.each(["memory", "sqlite"] as const)("%s store", (provider) => {
  const definition = () => define({ provider });

  test("reads newest first, filtered, and repeatedly", () => {
    const stores = createStores({ workspace });
    for (const [id, passed] of [["a", true], ["b", false], ["c", true]] as const) stores.run(definition(), "append", { record: { id, ok: passed } });

    // twice: a read cut short must not move where the next one starts
    for (let round = 0; round < 2; round++) {
      expect(stores.run(definition(), "latest").value).toEqual({ id: "c", ok: true });
      expect(stores.run(definition(), "last", { limit: 5, where: { ok: true } }).value).toEqual([{ id: "c", ok: true }, { id: "a", ok: true }]);
      expect(stores.run(definition(), "count").value).toBe(3);
    }
    stores.close();
  });

  test("keeps only the newest records and refuses a repeated unique value", () => {
    const stores = createStores({ workspace });
    const two = define({ provider, keep: 2, unique: "id" });
    for (const id of ["a", "b", "c"]) expect(stores.run(two, "append", { record: { id, ok: true } }).ok).toBe(true);

    expect(stores.run(two, "append", { record: { id: "c", ok: false } }).error?.code).toBe("STORE_DUPLICATE");
    expect(stores.run(two, "append", { record: { id: "a", ok: false } }).ok).toBe(true);
    expect(stores.run(two, "count").value).toBe(2);
    stores.close();
  });

  test("saves nothing that does not match the schema", () => {
    const stores = createStores({ workspace });
    expect(stores.run(definition(), "append", { record: { id: 1 } }).error?.code).toBe("STORE_RECORD_INVALID");
    expect(stores.run(definition(), "count").value).toBe(0);
    expect(stores.run(definition(), "latest").error?.code).toBe("STORE_NOT_FOUND");
    stores.close();
  });
});

describe("sqlite file", () => {
  const save = (definition: StoreDefinition) => {
    const stores = createStores({ workspace });
    const result = stores.run(definition, "append", { record: { id: "a", ok: true } });
    stores.close();
    return result;
  };

  test("outlives the run and is private to its owner", () => {
    save(define());
    const stores = createStores({ workspace });
    expect(stores.run(define(), "count").value).toBe(1);
    stores.close();
    if (process.platform !== "win32") expect(statSync(join(workspace, ".sam/store/Runs.db")).mode & 0o777).toBe(0o600);
  });

  test("reports records an added field no longer fits, and leaves them", () => {
    save(define());
    const changed = define({ schema: schema.extend({ note: z.string() }) });
    const stores = createStores({ workspace });
    expect(stores.run(changed, "count").error?.code).toBe("STORE_SCHEMA_MISMATCH");
    expect(stores.run(changed, "append", { record: { id: "b", ok: true, note: "" } }).error?.code).toBe("STORE_SCHEMA_MISMATCH");
    expect(stores.run(define(), "count").value).toBe(1);
    stores.close();
  });

  test.skipIf(process.platform === "win32")("does not follow a link out of the project", () => {
    const outside = mkdtempSync(join(tmpdir(), "sam-outside-"));
    symlinkSync(outside, join(workspace, "data"));
    expect(save(define({ path: "data/deep/x.db" })).error?.code).toBe("STORE_ERROR");
    expect(() => statSync(join(outside, "deep"))).toThrow();
    rmSync(outside, { recursive: true, force: true });
  });
});
