import { describe, expect, test } from "bun:test";
import { DiagnosticError } from "@sam-lang/diagnostics";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exitCodeForFormatError } from "./fmt";

const ROOT = join(import.meta.dir, "../../../..");
const CLI = join(import.meta.dir, "../cli.ts");

interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

async function runFmt(args: string[]): Promise<RunResult> {
  const proc = Bun.spawn({
    cmd: [process.execPath, CLI, "fmt", ...args],
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  return { stdout, stderr, exitCode };
}

const messy = [
  'provider P{protocol:"openai-compatible",base_url:env("URL")}',
  "schema S{text:string}",
  'agent A{provider:P,model:"x",system_prompt:"hi"}',
  "flow main(x:string){let res=use A<S>(x)",
  "return res}",
  "",
].join("\n");
const canonical = [
  "provider P {",
  '  protocol: "openai-compatible",',
  '  base_url: env("URL")',
  "}",
  "",
  "schema S {",
  "  text: string",
  "}",
  "",
  "agent A {",
  "  provider: P,",
  '  model: "x",',
  '  system_prompt: "hi"',
  "}",
  "",
  "flow main(x: string) {",
  "  let res = use A<S>(x)",
  "  return res",
  "}",
  "",
].join("\n");

describe("sam fmt", () => {
  test("rewrites a file in place", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-fmt-"));
    const file = join(workDir, "program.sb");
    await writeFile(file, messy, "utf8");

    try {
      const result = await runFmt([file]);
      expect(result.exitCode).toBe(0);
      expect(await readFile(file, "utf8")).toBe(canonical);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("--check accepts formatted files", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-fmt-"));
    const file = join(workDir, "program.sb");
    await writeFile(file, canonical, "utf8");

    try {
      const result = await runFmt(["--check", file]);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(await readFile(file, "utf8")).toBe(canonical);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("--check rejects unformatted files without writing", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-fmt-"));
    const file = join(workDir, "program.sb");
    await writeFile(file, messy, "utf8");

    try {
      const result = await runFmt(["--check", file]);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain("Unformatted:");
      expect(await readFile(file, "utf8")).toBe(messy);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("reports invalid source with the compile exit code", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-fmt-"));
    const file = join(workDir, "broken.sb");
    await writeFile(file, "agent {\n", "utf8");

    try {
      const result = await runFmt([file]);
      expect(result.exitCode).toBe(3);
      expect(result.stderr).toContain("error [syntax]");
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("reports a missing file with the usage exit code", async () => {
    const result = await runFmt(["does-not-exist.sb"]);
    expect(result.exitCode).toBe(2);
  });

  test("separates invalid source from internal formatter failures", () => {
    const invalid = new DiagnosticError({
      code: "syntax",
      severity: "error",
      message: "Unexpected token",
    });

    expect(exitCodeForFormatError(invalid)).toBe(3);
    expect(exitCodeForFormatError(new Error("printer bug"))).toBe(1);
  });
});
