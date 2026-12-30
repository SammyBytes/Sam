import { sam$unique } from "./index";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { linkSync, mkdtempSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { Database } from "bun:sqlite";
import { sensitive } from "../privacy/sensitive";
import { createSeal, newSalt } from "./seal";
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
    const two = define({ provider, keep: 2, schema: z.object({ id: sam$unique(z.string()), ok: z.boolean() }) });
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

describe("encrypted store", () => {
  const people = z.object({ id: z.string(), email: sensitive(z.string()), tags: sensitive(z.array(z.string())) });
  const definition: StoreDefinition = { name: "People", provider: "sqlite", schema: people, keep: 10, keyEnv: "STORE_KEY" };
  const person = { id: "a", email: "ada@example.com", tags: ["vip-client"] };
  const env = { STORE_KEY: "a-long-enough-test-key" };

  const on = <T>(work: (stores: ReturnType<typeof createStores>) => T, host: Parameters<typeof createStores>[0] = {}): T => {
    const stores = createStores({ workspace, env, ...host });
    try {
      return work(stores);
    } finally {
      stores.close();
    }
  };
  const save = (host = {}, store = definition) => on((stores) => stores.run(store, "append", { record: person }), host);
  const files = async () => {
    let text = "";
    for (const name of new Bun.Glob("**/*.db*").scanSync({ cwd: workspace, dot: true })) text += await Bun.file(join(workspace, name)).text();
    return text;
  };
  const edit = (sql: string) => {
    const db = new Database(join(workspace, ".sam/store/People.db"));
    db.run(sql);
    db.close();
  };

  test("writes no private value in clear, and reads and filters them", async () => {
    expect(save().ok).toBe(true);
    const written = await files();
    expect(written).not.toContain("ada@example.com");
    expect(written).not.toContain("vip-client");
    expect(on((stores) => stores.run(definition, "latest", { where: { email: person.email } })).value).toEqual(person);
  });

  test("with encrypt all, leaves no value in the file", async () => {
    const plain = { ...definition, schema: z.object({ id: z.string(), email: z.string(), tags: z.array(z.string()) }) };
    expect(save({ policy: { encrypt: "all" } }, plain).ok).toBe(true);
    expect(await files()).not.toContain("ada@example.com");
    // dropping the policy does not open it with less
    expect(on((stores) => stores.run(plain, "count")).error?.code).toBe("STORE_PROTECTION_ERROR");
  });

  test.each([
    ["no key", {}],
    ["a short key", { STORE_KEY: "short" }],
  ])("writes nothing with %s", async (_, given) => {
    expect(save({ env: given }).ok).toBe(false);
    expect(await files()).not.toContain("ada@example.com");
  });

  test("fails with another key, without the mark, and on altered or planted records", () => {
    save();
    const code = (host = {}, store = definition) => on((stores) => stores.run(store, "latest"), host).error?.code;
    expect(code({ env: { STORE_KEY: "another-long-enough-key" } })).toBe("STORE_PROTECTION_ERROR");
    expect(code({}, { ...definition, schema: z.object({ id: z.string(), email: z.string(), tags: z.array(z.string()) }) })).toBe("STORE_PROTECTION_ERROR");

    edit(`UPDATE records SET data = replace(data, '"email":"s1:', '"email":"s1:AAAA')`);
    expect(code()).toBe("STORE_PROTECTION_ERROR");
    edit(`UPDATE records SET data = '{"id":"x","email":"planted@example.com","tags":[]}'`);
    expect(code()).toBe("STORE_PROTECTION_ERROR");
  });

  test("uses the operator's folder", () => {
    const directory = join(workspace, "elsewhere");
    save({ policy: { directory } });
    expect(statSync(join(directory, "People.db")).isFile()).toBe(true);
  });

  test("stays readable when two processes open it while empty", () => {
    const first = createStores({ workspace, env });
    const second = createStores({ workspace, env });
    first.run(definition, "count");
    second.run(definition, "count");
    expect(first.run(definition, "append", { record: person }).ok).toBe(true);
    expect(second.run(definition, "append", { record: { ...person, id: "b" } }).ok).toBe(true);
    expect(on((stores) => stores.run(definition, "count")).value).toBe(2);
    first.close();
    second.close();
  });

  test("keeps the operator's key over the one a program names", () => {
    const host = { env: { ...env, HOME_LIKE: "/home/somebody/project" }, policy: { keyEnv: "STORE_KEY" } };
    save(host, { ...definition, keyEnv: "HOME_LIKE" });
    expect(on((stores) => stores.run(definition, "latest")).value).toEqual(person);
  });

  test("seals a value to its field and store", () => {
    const salt = newSalt();
    const seal = createSeal(env.STORE_KEY, salt, "People");
    const sealed = seal.seal("ada@example.com", "email");
    expect(seal.open(sealed, "email")).toBe("ada@example.com");
    expect(() => seal.open(sealed, "phone")).toThrow();
    expect(() => createSeal(env.STORE_KEY, salt, "Others").open(sealed, "email")).toThrow();
  });

  test("does not open for a program that changed which fields are private", () => {
    save();
    const without = (email: z.ZodTypeAny, tags: z.ZodTypeAny) => ({ ...definition, schema: z.object({ id: z.string(), email, tags }) });
    const policy = { encrypt: "all" as const };
    rmSync(join(workspace, ".sam"), { recursive: true, force: true });
    on((stores) => stores.run(definition, "append", { record: person }), policy);
    for (const changed of [without(z.string(), sensitive(z.array(z.string()))), without(z.string(), z.array(z.string()))]) {
      expect(on((stores) => stores.run(changed, "latest"), policy).error?.code).toBe("STORE_PROTECTION_ERROR");
    }
    edit(`UPDATE meta SET value = replace(value, '"email",', '')`);
    expect(on((stores) => stores.run(without(z.string(), sensitive(z.array(z.string()))), "latest"), policy).error?.code).toBe("STORE_PROTECTION_ERROR");
  });

  test("does not open a file that belongs to another store", () => {
    save();
    const other = { ...definition, name: "Other", path: ".sam/store/People.db" };
    expect(on((stores) => stores.run(other, "count")).error?.code).toBe("STORE_PROTECTION_ERROR");
  });

  test.each([
    ["a field in clear", "UPDATE records SET data = replace(data, '\"id\":\"a\"', '\"id\":\"z\"')"],
    ["the private values of another record", "UPDATE records SET data = substr(data, 1, instr(data, '{') - 1) || (SELECT substr(data, instr(data, '{')) FROM records ORDER BY seq DESC LIMIT 1)"],
  ])("does not open a record with %s changed", (_, sql) => {
    save();
    on((stores) => stores.run(definition, "append", { record: { ...person, id: "b", email: "bob@example.com" } }));
    edit(sql);
    expect(on((stores) => stores.run(definition, "count")).error?.code).toBe("STORE_PROTECTION_ERROR");
  });

  test("does not start over when the protection is missing", () => {
    save();
    edit("DELETE FROM meta");
    expect(save({ env: { STORE_KEY: "a-completely-different-key" } }).error?.code).toBe("STORE_PROTECTION_ERROR");
  });
});

describe.skipIf(process.platform === "win32")("planted files", () => {
  const count = (extra: Partial<StoreDefinition> = {}) => {
    const stores = createStores({ workspace });
    const result = stores.run(define(extra), "count");
    stores.close();
    return result;
  };

  test("are not written through or taken over", async () => {
    await Bun.write(join(workspace, "victim"), "precious");
    await Bun.write(join(workspace, ".sam/store/keep"), "");
    symlinkSync(join(workspace, "victim"), join(workspace, ".sam/store/.gitignore"));
    expect(count().ok).toBe(true);
    symlinkSync(join(workspace, "victim"), join(workspace, ".sam/store/Other.db-wal"));
    expect(count({ name: "Other" }).ok).toBe(false);
    expect(count({ path: "victim" }).ok).toBe(false);
    await Bun.write(join(workspace, "empty"), "");
    linkSync(join(workspace, "empty"), join(workspace, ".sam/store/Hard.db"));
    expect(count({ name: "Hard" }).ok).toBe(false);
    expect(Bun.file(join(workspace, "empty")).size).toBe(0);
    expect(await Bun.file(join(workspace, "victim")).text()).toBe("precious");
  });
});
