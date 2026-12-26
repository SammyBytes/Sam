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

const shared = (a: string, b: string) => {
  const [x, y] = [a.split("/"), b.split("/")];
  const first = x.findIndex((part, i) => part !== y[i]);
  return first < 0 ? x.length : first;
};

/** Tests that import any source, however indirectly: the fewest imports away first, then the nearest folder. */
export async function testsReaching(dir: string, tests: string[], sources: string[]): Promise<string[]> {
  const wanted = new Set(sources);
  const packages = workspaces(dir);
  const cache = new Map<string, string[]>();
  const imports = async (file: string) => {
    let found = cache.get(file);
    if (!found) cache.set(file, (found = importsOf(dir, file, await Bun.file(join(dir, file)).text(), packages)));
    return found;
  };
  const distance = async (test: string) => {
    const seen = new Set([test]);
    let level = [test];
    for (let steps = 0; level.length; steps++) {
      const next: string[] = [];
      for (const file of level) {
        if (wanted.has(file)) return steps;
        for (const found of await imports(file)) {
          if (seen.has(found)) continue;
          seen.add(found);
          next.push(found);
        }
      }
      level = next;
    }
  };
  const found: { test: string; steps: number }[] = [];
  for (const test of tests) {
    const steps = await distance(test);
    if (steps !== undefined) found.push({ test, steps });
  }
  const near = (test: string) => Math.max(...sources.map((source) => shared(test, source)));
  return found.sort((a, b) => a.steps - b.steps || near(b.test) - near(a.test)).map((f) => f.test);
}
