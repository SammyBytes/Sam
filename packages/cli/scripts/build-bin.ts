import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const packageDir = dirname(import.meta.dir);
const outDir = join(packageDir, "..", "..", "dist");

mkdirSync(outDir, { recursive: true });

const result = Bun.spawnSync(
  ["bun", "build", "src/cli.ts", "--compile", "--outfile", join(outDir, "sam")],
  { cwd: packageDir, stdout: "inherit", stderr: "inherit" },
);

process.exit(result.exitCode);
