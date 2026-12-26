// TypeScript and JavaScript run with `bun test`, sabotaged with StrykerJS.
import { existsSync, rmSync } from "node:fs";
import { join, posix } from "node:path";
import type { Box, Mutant } from "../../types";
import type { Adapter, MutationRequest } from "../adapter";
import { codeLines, exportedNames, manifestAlerts, testMarkers } from "./code";
import { parseJunit } from "./junit";
import { testsReaching } from "./related";
import { declarationsAt, statements } from "./statements";

export const STRYKER = "@stryker-mutator/core@10.2.0";

const TEST = /\.(test|spec)\.[cm]?[jt]sx?$/;
const SOURCE = /\.[cm]?[jt]sx?$/;

const isTest = (file: string) => TEST.test(file);
const path = (file: string) => `./${file}`;
const quote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function install(dir: string, args: string[]) {
  const run = Bun.spawn([process.execPath, ...args, "--ignore-scripts"], { cwd: dir, stdout: "ignore", stderr: "pipe" });
  const [error, code] = await Promise.all([new Response(run.stderr).text(), run.exited]);
  if (code !== 0) throw new Error(`bun ${args.join(" ")} failed: ${error.slice(-500)}`);
}

async function mutate(dir: string, { ranges, tests, skip, timeoutMs }: MutationRequest, box: Box): Promise<Mutant[]> {
  const without = skip.length ? ["-t", `^(?!(?:${skip.map(escape).join("|")})$)`] : [];
  const report = "reports/mutation/mutation.json";
  rmSync(join(dir, report), { force: true });
  await Bun.write(join(dir, "gate.stryker.json"), JSON.stringify({
    testRunner: "command",
    commandRunner: { command: ["bun", "test", ...tests.map(path), ...without].map(quote).join(" ") },
    mutate: ranges.map((r) => `${r.file}:${r.from}-${r.to}`),
    // the copy is disposable, and a sandbox copy would resolve workspace packages to the originals
    inPlace: true,
    coverageAnalysis: "off",
    reporters: ["json"],
    timeoutMS: 60000,
  }));
  const run = await box(["node", "node_modules/.bin/stryker", "run", "gate.stryker.json"], dir, timeoutMs);
  if (run.code !== 0 || !existsSync(join(dir, report))) {
    // the line that names the error, not the last of its stack
    const lines = run.output.replace(/\x1B\[[0-9;]*m/g, "").trim().split("\n");
    throw new Error(lines.find((line) => /\b\w*Error\b[:\]]| ERROR /.test(line))?.slice(0, 300) ?? lines.at(-1) ?? "no output");
  }
  const { files } = await Bun.file(join(dir, report)).json() as { files: Record<string, { mutants: StrykerMutant[] }> };
  return Object.entries(files).flatMap(([file, { mutants }]) => mutants.flatMap((m) => {
    const status = m.status === "Survived" || m.status === "NoCoverage" ? "survived"
      : m.status === "Killed" || m.status === "Timeout" ? "killed" : undefined;
    if (!status) return [];
    const { line, column } = m.location.start;
    return [{ file, line, column, mutator: m.mutatorName, replacement: m.replacement ?? "", status }];
  }));
}

interface StrykerMutant {
  status: string;
  mutatorName: string;
  replacement?: string;
  location: { start: { line: number; column: number } };
}

export const typescript: Adapter = {
  name: "typescript",
  testGuide: 'A bun test file: import { describe, expect, test } from "bun:test". Import the code under test with relative paths.',
  handles: (file) => SOURCE.test(file) && !isTest(file) && !file.endsWith(".d.ts"),
  isTest,
  codeLines,
  testMarkers,
  statements,
  declarationsAt,
  manifestAlerts,
  exports: exportedNames,
  blindTestPath: (source) => posix.join(posix.dirname(source), "gate.blind.test.ts"),
  async prepare(dir, mutation) {
    if (!existsSync(join(dir, "package.json"))) return;
    const locked = existsSync(join(dir, "bun.lock"));
    await install(dir, ["install", ...(locked ? ["--frozen-lockfile"] : [])]);
    if (mutation) await install(dir, ["add", "--dev", STRYKER]);
  },
  async relatedTests(dir, sources) {
    const all = [...new Bun.Glob("**/*.{test,spec}.{ts,tsx,js,jsx}").scanSync({ cwd: dir })]
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => !file.includes("node_modules/") && !file.endsWith("gate.blind.test.ts"));
    return testsReaching(dir, all.sort(), sources);
  },
  async runTests(dir, files, box) {
    const report = join(dir, "gate.junit.xml");
    rmSync(report, { force: true });
    await box(["bun", "test", ...files.map(path), "--reporter=junit", "--reporter-outfile=gate.junit.xml"], dir);
    return parseJunit(existsSync(report) ? await Bun.file(report).text() : "", files);
  },
  mutate,
};
