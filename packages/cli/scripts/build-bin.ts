#!/usr/bin/env bun
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

if (typeof Bun === "undefined") {
  console.error(
    "build:bin requires Bun (https://bun.sh). Run it with `bun run build:bin`.",
  );
  process.exit(1);
}

const packageDir = dirname(import.meta.dir);
const outDir = join(packageDir, "..", "..", "dist");

mkdirSync(outDir, { recursive: true });

const result = Bun.spawnSync(
  [
    process.execPath,
    "build",
    "src/cli.ts",
    "--compile",
    "--outfile",
    join(outDir, "sam"),
  ],
  { cwd: packageDir, stdout: "inherit", stderr: "inherit" },
);

process.exit(result.exitCode ?? 1);
