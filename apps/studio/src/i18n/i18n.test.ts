import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LANGUAGES, t } from ".";

test("every message the app asks for is written, and takes its values", () => {
  const src = join(import.meta.dir, "..");
  const used = [...new Bun.Glob("**/*.{ts,tsx}").scanSync(src)]
    .filter((file) => !file.endsWith(".test.ts"))
    .flatMap((file) => [...readFileSync(join(src, file), "utf8").matchAll(/\bt\("([a-z0-9-]+)"/g)].map((m) => m[1]!));
  expect(used.length).toBeGreaterThan(0);
  expect(used.filter((id) => t(id) === id)).toEqual([]);
  expect(t("project-open", { name: "demo" })).toBe("Open demo");
});

test("both languages say the same things", () => {
  const ids = (name: string) => [...readFileSync(join(import.meta.dir, `${name}.ftl`), "utf8").matchAll(/^([a-z0-9-]+) =/gm)].map((m) => m[1]!).sort();
  for (const [name] of LANGUAGES) expect(ids(name)).toEqual(ids("en"));
});
