import { describe, expect, test } from "bun:test";
import { DiagnosticError } from "@sam-lang/diagnostics";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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

async function runFmt(
  args: string[],
  options: { stdinText?: string } = {},
): Promise<RunResult> {
  const proc = Bun.spawn({
    cmd: [process.execPath, CLI, "fmt", ...args],
    cwd: ROOT,
    stdin: options.stdinText === undefined ? "ignore" : "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });

  if (options.stdinText !== undefined) {
    proc.stdin.write(options.stdinText);
    proc.stdin.end();
  }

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

  test("formats semantic errors without a compile failure", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-fmt-"));
    const file = join(workDir, "semantic.sb");
    await writeFile(file, "schema Reply{message:Missing}\n", "utf8");

    try {
      const result = await runFmt([file]);
      expect(result.exitCode).toBe(0);
      expect(await readFile(file, "utf8")).toBe(
        "schema Reply {\n  message: Missing\n}\n",
      );
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("reports a missing file with the usage exit code", async () => {
    const result = await runFmt(["does-not-exist.sb"]);
    expect(result.exitCode).toBe(2);
  });

  test("formats every .sb file under a directory recursively", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-fmt-"));
    const nested = join(workDir, "flows", "nested");
    await mkdir(nested, { recursive: true });
    await writeFile(join(workDir, "root.sb"), messy, "utf8");
    await writeFile(join(nested, "deep.sb"), messy, "utf8");
    await writeFile(join(workDir, "notes.txt"), "not sam\n", "utf8");

    try {
      const result = await runFmt([workDir]);
      expect(result.exitCode).toBe(0);
      expect(await readFile(join(workDir, "root.sb"), "utf8")).toBe(canonical);
      expect(await readFile(join(nested, "deep.sb"), "utf8")).toBe(canonical);
      expect(await readFile(join(workDir, "notes.txt"), "utf8")).toBe(
        "not sam\n",
      );
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("skips hidden and dependency directories", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-fmt-"));
    await mkdir(join(workDir, ".hidden"), { recursive: true });
    await mkdir(join(workDir, "node_modules", "pkg"), { recursive: true });
    const hidden = join(workDir, ".hidden", "hidden.sb");
    const dependency = join(workDir, "node_modules", "pkg", "dep.sb");
    await writeFile(hidden, messy, "utf8");
    await writeFile(dependency, messy, "utf8");

    try {
      const result = await runFmt([workDir]);
      expect(result.exitCode).toBe(0);
      expect(await readFile(hidden, "utf8")).toBe(messy);
      expect(await readFile(dependency, "utf8")).toBe(messy);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("--check reports every unformatted file and writes none", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "sam-fmt-"));
    await mkdir(join(workDir, "flows"));
    const one = join(workDir, "one.sb");
    const two = join(workDir, "flows", "two.sb");
    await writeFile(one, messy, "utf8");
    await writeFile(two, messy, "utf8");

    try {
      const result = await runFmt(["--check", workDir]);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain("one.sb");
      expect(result.stderr).toContain("two.sb");
      expect(await readFile(one, "utf8")).toBe(messy);
      expect(await readFile(two, "utf8")).toBe(messy);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  });

  test("--stdin writes the formatted source to stdout", async () => {
    const result = await runFmt(["--stdin"], { stdinText: messy });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe(canonical);
    expect(result.stderr).toBe("");
  });

  test("--stdin --check fails on unformatted input", async () => {
    const messyResult = await runFmt(["--stdin", "--check"], {
      stdinText: messy,
    });
    const canonicalResult = await runFmt(["--stdin", "--check"], {
      stdinText: canonical,
    });

    expect(messyResult.exitCode).toBe(1);
    expect(messyResult.stdout).toBe("");
    expect(messyResult.stderr).toContain("Unformatted: <stdin>");
    expect(canonicalResult.exitCode).toBe(0);
    expect(canonicalResult.stdout).toBe("");
    expect(canonicalResult.stderr).toBe("");
  });

  test("--stdin rejects a path argument", async () => {
    const result = await runFmt(["--stdin", "program.sb"], {
      stdinText: canonical,
    });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("does not accept a path");
  });

  test("rejects a missing path argument", async () => {
    const result = await runFmt([]);

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("Missing path");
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
