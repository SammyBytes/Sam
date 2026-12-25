// Fails when a dependency of Sam Studio is not pinned to an exact version.
// Exact pins plus committed lockfiles make every build reproducible.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const problems: string[] = [];

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const exact = /^(npm:\S+@)?\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
  for (const [name, range] of Object.entries<string>(pkg[section] ?? {})) {
    // `workspace:*` is this repository's own code, fixed by the commit
    if (range !== "workspace:*" && !exact.test(range)) problems.push(`package.json ${section}.${name}: "${range}"`);
  }
}

// Cargo: every version requirement in a dependency table must start with `=`.
let inDeps = false;
for (const line of readFileSync(join(root, "src-tauri/Cargo.toml"), "utf8").split("\n")) {
  const header = line.match(/^\[(.+)\]$/);
  if (header) inDeps = /dependencies$/.test(header[1]!);
  const version = inDeps && line.match(/^[\w-]+\s*=\s*"([^"]+)"|version\s*=\s*"([^"]+)"/);
  const req = version && (version[1] ?? version[2]);
  if (req && !req.startsWith("=")) problems.push(`Cargo.toml: ${line.trim()}`);
}

if (problems.length > 0) {
  console.error(`Unpinned dependencies:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("All Sam Studio dependencies are pinned.");
