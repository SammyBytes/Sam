import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { generateCode } from "@sam-lang/compiler";
import {
  chunk,
  createRuntime,
  createUsageCollector,
  FileReadError,
  runCheck,
  type FlowUsageReport,
} from "@sam-lang/runtime";
import { cleanupEphemeralFile } from "../ephemeral";
import type { PreparedProgram } from "./program";

/** Result of executing a prepared program, including runtime-owned usage. */
export interface ExecuteOutcome {
  /** Whatever the entry flow returned. */
  result: unknown;
  /** Aggregated token and cost usage for this run. */
  usage: FlowUsageReport;
}

/**
 * Compiles the program, executes it in a temporary module and cleans up.
 *
 * @remarks
 * The generated file lives outside the project, so it has no dependency on the
 * caller's `node_modules`. The runtime symbols are injected into `globalThis`
 * for the generated module, which is the `useGlobalRuntime` contract. The
 * injected `createRuntime` shares one usage collector, so the CLI can report
 * every agent call without changing the flow result.
 *
 * @param program - Parsed program and coerced arguments.
 * @returns The flow result and the aggregated usage.
 */
export async function executeProgram(
  program: PreparedProgram,
): Promise<ExecuteOutcome> {
  const tsCode = generateCode(program.ast, {
    useGlobalRuntime: true,
    sourceDir: program.sourceDir,
  });

  const tempFile = join(tmpdir(), `sam-run-${crypto.randomUUID()}.ts`);
  const usageCollector = createUsageCollector();
  let runtime: ReturnType<typeof createRuntime> | undefined;

  const createRuntimeWithUsage: typeof createRuntime = (
    agents,
    providers = [],
    runtimeOptions = {},
    capabilities = [],
  ) => {
    runtime = createRuntime(
      agents,
      providers,
      {
        ...runtimeOptions,
        usage: usageCollector,
      },
      capabilities,
    );
    return runtime;
  };

  try {
    Object.assign(globalThis, {
      z,
      createRuntime: createRuntimeWithUsage,
      chunk,
      runCheck,
    });
    await Bun.write(tempFile, tsCode);
    const mod = await import(pathToFileURL(tempFile).href);
    try {
      const result = await mod[program.entryFlow.name](...program.typedArgs);
      return { result, usage: usageCollector.report() };
    } catch (error) {
      if (error instanceof FileReadError) {
        return {
          result: {
            ok: false,
            error: {
              code: "FILE_READ_ERROR",
              message: error.message,
            },
          },
          usage: usageCollector.report(),
        };
      }
      throw error;
    }
  } finally {
    runtime?.dispose();
    await cleanupEphemeralFile(tempFile);
  }
}
