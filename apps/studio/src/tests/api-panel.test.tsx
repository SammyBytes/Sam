// The panel of the api card. There is no DOM here, so the components are read as text.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const read = (file: string) => (existsSync(join(ROOT, file)) ? readFileSync(join(ROOT, file), "utf8") : "");
const panel = () => ["ApiPanel", "ApiKey", "ApiBody"].map((name) => read(`features/inspector/api/${name}.tsx`)).join("\n");
const asked = () => [...panel().matchAll(/\btr\("([\w.-]+)"/g)].map((m) => m[1]!);
const messages = (file: string) => new Map([...read(file).matchAll(/^([\w.-]+) = (.*(?:\n[ \t]+.*)*)/gm)].map((m) => [m[1]!, m[2]!]));
const said = (file: string) => asked().map((id) => messages(file).get(id) ?? "").join("\n");

describe("the api panel", () => {
  test("is shown by the inspector", () => {
    expect(read("features/inspector/Inspector.tsx")).toContain("<ApiPanel");
  });

  test("says that without answer fields there is no data", () => {
    expect(said("i18n/en.ftl")).toMatch(/\b(no|without)\b[^\n]*(field|data)/i);
    expect(said("i18n/es.ftl")).toMatch(/\b(sin|no)\b[^\n]*(campo|dato)/i);
  });

  test("has every message in both languages", () => {
    expect(asked().length).toBeGreaterThan(0);
    for (const file of ["i18n/en.ftl", "i18n/es.ftl"]) expect(asked().filter((id) => !messages(file).has(id))).toEqual([]);
  });

  test("saves the key value to the keychain and clears it", () => {
    const key = read("features/inspector/api/ApiKey.tsx");
    expect(key).toContain('type="password"');
    expect(key).toContain("saveEnv(");
    expect(key).toMatch(/set\w+\(""\)/);
    expect(key).toContain(".saved(");
  });

  test("keeps the key value out of the browser storage and the console", () => {
    const key = read("features/inspector/api/ApiKey.tsx");
    expect(key).not.toBe("");
    expect(key).not.toMatch(/localStorage|sessionStorage|console\./);
  });
});
