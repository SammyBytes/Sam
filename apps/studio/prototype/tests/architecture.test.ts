import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
/** Which folders each folder may import from. `core` is pure: no interface, no browser state; it only asks `i18n` for words. */
const RULES: Record<string, string[]> = { core: ["core", "i18n"], ui: ["ui", "core", "i18n"], state: ["state", "core", "i18n"], actions: ["actions", "state", "core", "features", "i18n"], server: ["server"] };

test("folders only import what their layer allows", () => {
  const wrong: string[] = [];
  for (const file of new Bun.Glob("**/*.{ts,tsx}").scanSync(ROOT)) {
    const layer = file.split(sep)[0]!;
    const allowed = RULES[layer];
    if (!allowed || file.includes(".test.")) continue;
    for (const [, spec] of readFileSync(join(ROOT, file), "utf8").matchAll(/from "(\.[^"]+)"/g)) {
      const to = relative(ROOT, resolve(ROOT, dirname(file), spec!)).split(sep)[0]!;
      if (!allowed.includes(to)) wrong.push(`${file} imports ${spec}`);
      if (layer === "core" && /solid-js/.test(spec!)) wrong.push(`${file} imports the interface`);
    }
  }
  expect(wrong).toEqual([]);
});

test("colours are named once, in the theme", () => {
  const loose = [...new Bun.Glob("styles/*.css").scanSync(ROOT)].filter((f) => !f.endsWith("theme.css") && /#[0-9a-fA-F]{3,8}\b/.test(readFileSync(join(ROOT, f), "utf8")));
  expect(loose).toEqual([]);
});
