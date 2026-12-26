// The two steps that need judgment. Each is a Sam flow with a spending cap.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SAM = resolve(import.meta.dir, "../..");

export interface Answer<T> {
  value: T;
  costUsd: number;
}

export interface Models {
  promises(task: string): Promise<Answer<string[]>>;
  /** One test file, written from the promises alone. */
  test(input: string): Promise<Answer<string>>;
}

export async function flow<T>(file: string, input: string): Promise<Answer<T>> {
  // an empty folder: the writer has no tools, and nothing to find with them
  const workspace = await mkdtemp(join(tmpdir(), "sam-gate-ws-"));
  try {
    const run = Bun.spawn([process.execPath, "packages/cli/src/cli.ts", "run", file, "--json", "--no-stdin", "--", input], {
      cwd: SAM,
      env: { ...process.env, GATE_WS: workspace },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, error] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
    let report: { result?: { ok: boolean; value: T }; usage?: { totals: { costUsd: number | null } }; error?: { message: string } };
    try {
      report = JSON.parse(out);
    } catch {
      throw new Error(`${file} failed: ${error.slice(-800)}`);
    }
    if (!report.result?.ok) throw new Error(`${file} failed: ${report.error?.message ?? "no result"}`);
    return { value: report.result.value, costUsd: report.usage?.totals.costUsd ?? 0 };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

export const samModels: Models = {
  async promises(task) {
    const { value, costUsd } = await flow<{ promises: string[] }>("ci/sam/gate-promises.sb", task);
    return { value: value.promises, costUsd };
  },
  async test(input) {
    const { value, costUsd } = await flow<{ code: string }>("ci/sam/gate-tests.sb", input);
    return { value: value.code, costUsd };
  },
};
