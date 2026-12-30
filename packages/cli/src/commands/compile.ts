import { loadMcpLock } from "./mcp/lockFile";
import { loadAllowedHosts, loadApprovalRequired, loadAuditConfig, loadStoreConfig } from "@sam-lang/analysis";
import { defineCommand } from "citty";
import { dirname, resolve } from "node:path";
import { generateCode, Parser, tokenize } from "@sam-lang/compiler";
import { ExitCode } from "../exitCodes";
import { MissingSourceFileError, readSource } from "./run/input";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default defineCommand({
  meta: {
    name: "compile",
    description: "Compile a .sb file to TypeScript",
  },
  args: {
    file: {
      type: "positional",
      description: "Path to the .sb source file",
      required: true,
    },
    out: {
      type: "string",
      alias: "o",
      description: "Output .ts file path (prints to stdout if omitted)",
    },
  },
  async run({ args }) {
    const sourcePath = resolve(args.file);

    let source: string;
    try {
      source = await readSource(sourcePath, args.file);
    } catch (error) {
      if (error instanceof MissingSourceFileError) {
        console.error(error.message);
        process.exit(ExitCode.Usage);
      }
      console.error(errorMessage(error));
      process.exit(ExitCode.Internal);
    }

    let output: string;
    try {
      const ast = new Parser(tokenize(source)).parse();
      const sourceDir = dirname(sourcePath);
      if (await loadAuditConfig(sourceDir)) {
        throw new Error("sam.toml has [audit]: compiled output keeps no record, so use `sam run`.");
      }
      // the project's policy travels with the output, which does not read sam.toml
      output = generateCode(ast, {
        sourceDir,
        apiAllowedHosts: await loadAllowedHosts(sourceDir),
        mcpAllowedHosts: await loadAllowedHosts(sourceDir, "mcp"),
        mcpLock: loadMcpLock(sourcePath),
        requireApproval: await loadApprovalRequired(sourceDir),
        storePolicy: await loadStoreConfig(sourceDir),
      });
    } catch (error) {
      process.stderr.write(`${errorMessage(error)}\n`);
      process.exit(ExitCode.Compile);
    }

    if (args.out) {
      await Bun.write(args.out, output);
      console.log(`Compiled successfully: ${args.file} -> ${args.out}`);
      return;
    }

    process.stdout.write(output);
  },
});