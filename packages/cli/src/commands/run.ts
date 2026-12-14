import { defineCommand } from "citty";
import { resolve } from "node:path";
import { ExitCode } from "../exitCodes";
import { extractFlowArgs } from "./run/args";
import { formatDryRunReport } from "./run/dryRun";
import { executeProgram } from "./run/execute";
import { MissingSourceFileError, readPipedStdin, readSource } from "./run/input";
import { reportResult } from "./run/output";
import { InvalidFlowArgsError, prepareProgram } from "./run/program";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default defineCommand({
  meta: {
    name: "run",
    description: "Compile and execute a .sb file directly",
  },
  args: {
    file: {
      type: "positional",
      description: "Path to the .sb source file",
      required: true,
    },
    flow: {
      type: "string",
      alias: "f",
      description: "Specific public flow name to execute",
    },
    report: {
      type: "boolean",
      description: "Print token and cost usage to stderr",
    },
    json: {
      type: "boolean",
      description: "Print the flow result and usage as one JSON object",
    },
    dryRun: {
      type: "boolean",
      description: "Print planned agent and check calls without executing them",
    },
  },
  async run({ args, rawArgs }) {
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

    const flowArgs = extractFlowArgs(rawArgs, args.file);
    const stdinText = await readPipedStdin(flowArgs);

    let program: ReturnType<typeof prepareProgram>;
    try {
      program = prepareProgram(
        source,
        sourcePath,
        args.flow,
        flowArgs,
        stdinText,
      );
    } catch (error) {
      if (error instanceof InvalidFlowArgsError) {
        console.error(error.message);
        process.exit(ExitCode.Usage);
      }
      console.error(errorMessage(error));
      process.exit(ExitCode.Compile);
    }

    const outcome = await executeProgram(program, { dryRun: args.dryRun });

    if (args.dryRun && !args.json && outcome.dryRun) {
      console.error(formatDryRunReport(outcome.dryRun));
    }

    reportResult(outcome.result, {
      usage: outcome.usage,
      report: args.report,
      json: args.json,
      dryRun: outcome.dryRun,
    });
  },
});
