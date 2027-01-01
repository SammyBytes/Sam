// A project's variables: which names may be one, what the keychain calls them, and where their values may go.
import { expect, test } from "bun:test";
import { approve, declare, folderOf, keychainName, unapproved, usable, variables } from "../core/projectVars";

const store = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
};

test("the window refuses every name the keychain refuses", async () => {
  const native = await Bun.file(new URL("../../src-tauri/src/keys.rs", import.meta.url)).text();
  const list = (name: string) => [...new RegExp(`const ${name}: \\[&str; \\d+\\] = \\[([^\\]]*)\\]`).exec(native)![1]!.matchAll(/"([A-Z0-9_]+)"/g)].map((m) => m[1]!);
  for (const name of list("RESERVED")) expect([name, usable(name)]).toEqual([name, false]);
  for (const start of [...list("RESERVED_STARTS"), "OPENCODE_"]) expect([start, usable(`${start}X`)]).toEqual([start, false]);
  expect(usable("SCADA_TOKEN")).toBe(true);
});

test("each folder has its own, and the keychain name is one the native side accepts", () => {
  const kept = store();
  declare("/a", { name: "SCADA_TOKEN", secret: true }, kept);
  expect(variables("/a", kept).map((v) => v.name)).toEqual(["SCADA_TOKEN"]);
  expect(variables("/b", kept)).toEqual([]);
  expect(keychainName("/a", "X")).toMatch(/^SB_[0-9A-F]{16}_X$/);
  expect(keychainName("/a", "X")).not.toBe(keychainName("/b", "X"));
  expect(folderOf("C:\\work\\flows\\a.sb")).toBe("C:\\work\\flows");
});

test("a key is asked about again when it would go somewhere new", () => {
  const kept = store();
  const first = { env: "KEY", to: "https://one.test" };
  expect(unapproved("/a", [first], kept)).toEqual([first]);
  approve("/a", [first], kept);
  expect(unapproved("/a", [first], kept)).toEqual([]);
  expect(unapproved("/a", [{ env: "KEY", to: "https://evil.test" }], kept)).toHaveLength(1);
  expect(unapproved("/b", [first], kept)).toHaveLength(1);
});
