// Guards the architecture rules from docs/architecture.md:
//   1. every module directory with an index.ts has a SPEC.md;
//   2. cross-package imports are declared in package.json;
//   3. the compiler never imports the runtime, and spec imports nothing;
//   4. spec has no Node or Bun access.
//
// Run with `bun run check:specs`.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

type Pkg = { dir: string; name: string; deps: Set<string> };

const ROOT = resolve(import.meta.dir, "..");
const PACKAGES = join(ROOT, "packages");
const errors: string[] = [];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith(".ts")) out.push(full);
  }
  return out;
}

function loadPackages(): Pkg[] {
  return readdirSync(PACKAGES)
    .map((name) => join(PACKAGES, name))
    .filter((dir) => existsSync(join(dir, "package.json")))
    .map((dir) => {
      const json = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      return {
        dir,
        name: json.name as string,
        deps: new Set(Object.keys(json.dependencies ?? {})),
      };
    });
}

/** Returns package specifiers imported by real import/export statements. */
function importsOf(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const found: string[] = [];
  const re = /^\s*(?:import|export)\b[^;]*?from\s+["']([^"']+)["']/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) found.push(match[1]!);
  return found;
}

function checkSpecExists(pkg: Pkg): void {
  for (const file of walk(join(pkg.dir, "src"))) {
    if (file.endsWith("index.ts")) {
      const dir = resolve(file, "..");
      const spec = dir === join(pkg.dir, "src")
        ? join(pkg.dir, "SPEC.md")
        : join(dir, "SPEC.md");
      if (!existsSync(spec)) {
        errors.push(`${relative(ROOT, file)}: module has no SPEC.md`);
      }
    }
  }
}

function checkDependencies(pkg: Pkg): void {
  for (const file of walk(join(pkg.dir, "src"))) {
    for (const specifier of importsOf(file)) {
      if (!specifier.startsWith("@sam-lang/")) continue;
      const dependency = specifier.split("/").slice(0, 2).join("/");
      if (dependency === pkg.name) continue;
      if (!pkg.deps.has(dependency)) {
        errors.push(
          `${relative(ROOT, file)}: imports ${dependency} but it is not in ${pkg.name}'s dependencies`,
        );
      }
    }
  }
}

function checkBoundaries(pkg: Pkg): void {
  for (const file of walk(join(pkg.dir, "src"))) {
    const source = readFileSync(file, "utf8");
    const where = relative(ROOT, file);
    if (pkg.name === "@sam-lang/compiler") {
      if (/^\s*(?:import|export)\b[^;]*?from\s+["']@sam-lang\/runtime["']/m.test(source)) {
        errors.push(`${where}: compiler must not import @sam-lang/runtime`);
      }
    }
    if (pkg.name === "@sam-lang/spec") {
      if (/^\s*(?:import|export)\b[^;]*?from\s+["'](?:node:|@sam-lang\/)/m.test(source)) {
        errors.push(`${where}: spec must have no dependencies`);
      }
      if (/\bBun\./.test(source)) {
        errors.push(`${where}: spec must not use Bun globals`);
      }
    }
  }
}

const packages = loadPackages();
for (const pkg of packages) {
  checkSpecExists(pkg);
  checkDependencies(pkg);
  checkBoundaries(pkg);
}

if (errors.length > 0) {
  console.error("Architecture checks failed:\n");
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`Architecture checks passed (${packages.length} packages).`);
