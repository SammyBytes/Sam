import { isDiagnosticError, formatDiagnostic } from "@sam-lang/diagnostics";
import { McpError } from "@sam-lang/runtime";
import { defineCommand } from "citty";
import { resolve } from "node:path";
import { ExitCode } from "../../exitCodes";
import { syncMcp } from "./sync";

const sync = defineCommand({
  meta: {
    name: "sync",
    description: "Ask each mcp server for its tools and write the lock file. Starts local servers and uses their tokens",
  },
  args: { file: { type: "positional", description: "Path to the .sb source file", required: true } },
  async run({ args }) {
    try {
      await syncMcp(resolve(args.file), (line) => console.log(line));
    } catch (error) {
      if (isDiagnosticError(error)) {
        console.error(formatDiagnostic(error.diagnostic, { file: args.file }));
        process.exit(ExitCode.Compile);
      }
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(error instanceof McpError ? ExitCode.Usage : ExitCode.Internal);
    }
  },
});

export default defineCommand({
  meta: { name: "mcp", description: "Work with the mcp servers a program declares" },
  subCommands: { sync },
});
