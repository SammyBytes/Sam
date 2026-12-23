import { $ } from "bun";
import { copyFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

// Tauri's `externalBin` expects `binaries/sam-<target-triple>`, so the compiled
// CLI is copied there under the host triple. Always rebuilt: a stale sidecar
// would silently run a different `sam` than the one in this checkout.
const repoRoot = resolve(import.meta.dir, "../../..");
const host = (await $`rustc -vV`.text()).match(/^host: (\S+)$/m)?.[1];
if (!host) throw new Error("Could not read the host target triple from `rustc -vV`.");

await $`bun run build:bin`.cwd(repoRoot);

const target = join(import.meta.dir, "../src-tauri/binaries");
mkdirSync(target, { recursive: true });
// on Windows the compiled binary, and the sidecar Tauri looks for, end in `.exe`
const exe = process.platform === "win32" ? ".exe" : "";
copyFileSync(join(repoRoot, `dist/sam${exe}`), join(target, `sam-${host}${exe}`));
console.log(`sidecar ready: binaries/sam-${host}${exe}`);
