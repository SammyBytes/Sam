import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

/** Name and entry file of every package of the repository, for imports by name. */
function workspaces(dir: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const manifest of new Bun.Glob("*/*/package.json").scanSync({ cwd: dir })) {
    const folder = posix.dirname(manifest.replaceAll("\\", "/"));
    const { name, exports, main } = JSON.parse(readFileSync(join(dir, manifest), "utf8")) as { name?: string; exports?: unknown; main?: string };
    const root = typeof exports === "object" && exports ? (exports as Record<string, unknown>)["."] ?? exports : exports;
    const declared = [root, main, "src/index.ts"].find((entry) => typeof entry === "string" && isFile(join(dir, folder, entry)));
    if (name && declared) found.set(name, posix.join(folder, declared as string));
  }
  return found;
}

/** Follows relative imports and imports of the repository's own packages. */
function importsOf(dir: string, file: string, source: string, packages: Map<string, string>): string[] {
  return [...source.matchAll(/(?:from|import)\s*\(?\s*["']([^"'\n]+)["']/g)].flatMap(([, specifier]) => {
    const named = packages.get(specifier!);
    if (named) return [named];
    if (!specifier!.startsWith(".")) return [];
    const target = posix.join(posix.dirname(file), specifier!);
    const found = [target, `${target}.ts`, `${target}.tsx`, `${target}/index.ts`].find((c) => isFile(join(dir, c)));
    return found ? [found] : [];
  });
}

export async function testsReaching(dir: string, tests: string[], sources: string[]): Promise<string[]> {
  const wanted = new Set(sources);
  const packages = workspaces(dir);
  const cache = new Map<string, string[]>();
  const reaches = async (start: string) => {
    const seen = new Set([start]);
    for (const file of seen) {
      if (wanted.has(file)) return true;
      let next = cache.get(file);
      if (!next) cache.set(file, (next = importsOf(dir, file, await Bun.file(join(dir, file)).text(), packages)));
      for (const found of next) seen.add(found);
    }
    return false;
  };
  const found: string[] = [];
  for (const test of tests) if (await reaches(test)) found.push(test);
  return found;
}
