// Enforces the architecture of apps/studio/src:
//   1. a folder may import only the folders listed in RULES;
//   2. only `menu/` may touch Tauri;
//   3. hex colours and easing curves are named in `tokens/` or in the theme, nowhere else.
// Run with `bun run check:boundaries`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative, resolve, sep } from "node:path";

const SRC = resolve(import.meta.dir, "../src");

/** Which sibling folders each folder may import. Files directly in `src/` are the app root: unrestricted. */
export const RULES: Record<string, readonly string[]> = {
  tokens: [],
  styles: ["tokens"],
  // `core` is pure: no interface, no browser state; it only asks `i18n` for words
  core: ["i18n"],
  i18n: ["menu"],
  ui: ["tokens", "core", "i18n"],
  state: ["core", "i18n"],
  actions: ["state", "core", "features", "i18n"],
  features: ["actions", "state", "core", "ui", "i18n", "styles"],
  menu: ["core", "state", "ui", "tokens", "i18n", "styles"],
  tests: ["core", "state", "actions", "features", "ui", "i18n", "menu", "tokens"],
};

/** The menu window holds the bridges to the native side; the editor inside it reaches them through its parent. */
const TAURI_OWNERS = new Set(["menu"]);

export type SourceFile = { path: string; text: string };

/** Top-level folder of a path relative to `src/` (`ui` or `ui/Button.tsx`), or `app` for root files. */
export const layerOf = (rel: string): string => {
  const first = rel.split("/")[0]!;
  return rel.includes("/") || first in RULES ? first : "app";
};

const IMPORT = /(?:\bfrom\s+|\bimport\s+|@import\s+)["']([^"']+)["']/g;

export function findViolations(files: SourceFile[]): string[] {
  const problems: string[] = [];
  for (const { path, text } of files) {
    const layer = layerOf(path);
    for (const [, spec] of text.matchAll(IMPORT)) {
      if (spec!.startsWith("@tauri-apps/") && !TAURI_OWNERS.has(layer)) {
        problems.push(`${path}: "${layer}" may not import Tauri (${spec})`);
      }
      if (!spec!.startsWith(".") || layer === "app") continue;
      const target = layerOf(posix.normalize(posix.join(posix.dirname(path), spec!)));
      if (target !== layer && target !== "app" && !RULES[layer]?.includes(target)) {
        problems.push(`${path}: "${layer}" may not import "${target}" (${spec})`);
      }
      if (target === "app") problems.push(`${path}: "${layer}" may not import app root files (${spec})`);
    }
  }
  return problems;
}

const LITERALS: [RegExp, string][] = [
  [/#[0-9a-fA-F]{3,8}\b/, "hex color"],
  [/cubic-bezier\(/, "literal easing"],
];

/** Literal design values found in a stylesheet. Tokens are the only place they may live. */
export function findCssLiterals({ path, text }: SourceFile): string[] {
  const body = text.replace(/\/\*[\s\S]*?\*\//g, "");
  return body.split("\n").flatMap((line, i) =>
    LITERALS.filter(([re]) => re.test(line)).map(
      ([, what]) => `${path}:${i + 1}: ${what} in "${line.trim()}"`,
    ),
  );
}

function read(dir: string): SourceFile[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return read(full);
    return /\.(tsx?|css)$/.test(name) && !name.endsWith(".test.ts")
      ? [{ path: relative(SRC, full).split(sep).join("/"), text: readFileSync(full, "utf8") }]
      : [];
  });
}

if (import.meta.main) {
  const files = read(SRC);
  const css = files.filter((f) => f.path.endsWith(".css") && !f.path.startsWith("tokens/") && !f.path.endsWith("theme.css"));
  const problems = [...findViolations(files), ...css.flatMap(findCssLiterals)];
  if (problems.length > 0) {
    console.error(`Architecture problems:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`Checked ${files.length} files: dependency rules and token usage hold.`);
}
