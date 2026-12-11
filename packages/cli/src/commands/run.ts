import { defineCommand } from "citty";
import { resolve } from "node:path";
import { extractFlowArgs } from "./run/args";
import { executeProgram } from "./run/execute";
import { MissingSourceFileError, readPipedStdin, readSource } from "./run/input";
import { reportResult } from "./run/output";
import { prepareProgram } from "./run/program";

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
  },
  async run({ args, rawArgs }) {
    const sourcePath = resolve(args.file);

    let source: string;
    try {
      source = await readSource(sourcePath, args.file);
    } catch (error) {
      if (error instanceof MissingSourceFileError) {
        console.error(error.message);
        process.exit(1);
      }
      throw error;
    }

    const flowArgs = extractFlowArgs(rawArgs, args.file);
    const stdinText = await readPipedStdin(flowArgs);
    const program = prepareProgram(
      source,
      sourcePath,
      args.flow,
      flowArgs,
      stdinText,
    );

    const outcome = await executeProgram(program);
    reportResult(outcome.result, {
      usage: outcome.usage,
      report: args.report,
      json: args.json,
    });
  },
});
