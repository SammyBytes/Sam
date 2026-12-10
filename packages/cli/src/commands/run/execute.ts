import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { generateCode } from "@sam-lang/compiler";
import { chunk, createRuntime, FileReadError, runCheck } from "@sam-lang/runtime";
import { cleanupEphemeralFile } from "../ephemeral";
import type { PreparedProgram } from "./program";

/**
 * Compiles the program, executes it in a temporary module and cleans up.
 *
 * @remarks
 * The generated file lives outside the project, so it has no dependency on the
 * caller's `node_modules`. The runtime symbols are injected into `globalThis`
 * for the generated module, which is the `useGlobalRuntime` contract.
 *
 * @param program - Parsed program and coerced arguments.
 * @returns Whatever the entry flow returned.
 */
export async function executeProgram(
  program: PreparedProgram,
): Promise<unknown> {
  const tsCode = generateCode(program.ast, {
    useGlobalRuntime: true,
    sourceDir: program.sourceDir,
  });

  const tempFile = join(tmpdir(), `sam-run-${crypto.randomUUID()}.ts`);

  try {
    Object.assign(globalThis, { z, createRuntime, chunk, runCheck });
    await Bun.write(tempFile, tsCode);
    const mod = await import(pathToFileURL(tempFile).href);
    try {
      return await mod[program.entryFlow.name](...program.typedArgs);
    } catch (error) {
      if (error instanceof FileReadError) {
        return {
          ok: false,
          error: {
            code: "FILE_READ_ERROR",
            message: error.message,
          },
        };
      }
      throw error;
    }
  } finally {
    await cleanupEphemeralFile(tempFile);
  }
}
