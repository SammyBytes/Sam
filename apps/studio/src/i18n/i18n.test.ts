import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { t } from ".";

test("every message the app asks for is written, and takes its values", () => {
  const src = join(import.meta.dir, "..");
  const used = [...new Bun.Glob("**/*.{ts,tsx}").scanSync(src)]
    .filter((file) => !file.endsWith(".test.ts"))
    .flatMap((file) => [...readFileSync(join(src, file), "utf8").matchAll(/\bt\("([a-z0-9-]+)"/g)].map((m) => m[1]!));
  expect(used.length).toBeGreaterThan(0);
  expect(used.filter((id) => t(id) === id)).toEqual([]);
  expect(t("project-open", { name: "demo" })).toBe("Open demo");
});
