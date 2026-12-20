import { defineCommand } from "citty";
import { resolve } from "node:path";
import {
  Parser,
  resolveEntryFlow,
  tokenize,
  type ProgramNode,
} from "@sam-lang/compiler";
import { formatDiagnostic, isDiagnosticError } from "@sam-lang/diagnostics";
import { ExitCode } from "../../exitCodes";
import { MissingSourceFileError, readSource } from "../run/input";
import { formatPlan } from "./formatPlan";
import { planFlow } from "./planProgram";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default defineCommand({
  meta: {
    name: "plan",
    description: "Print every agent and check call a flow can reach",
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
      description: "Specific public flow name to plan",
    },
    json: {
      type: "boolean",
      description: "Print the plan as one JSON object",
    },
    full: {
      type: "boolean",
      description:
        "Also list if, for and loop nodes that contain no agent or check calls",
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

    let program: ProgramNode;
    let report: ReturnType<typeof planFlow>;
    try {
      program = new Parser(tokenize(source)).parse();
      report = planFlow(program, resolveEntryFlow(program, args.flow), {
        full: args.full === true,
      });
    } catch (error) {
      if (isDiagnosticError(error)) {
        console.error(formatDiagnostic(error.diagnostic, { file: args.file }));
        process.exit(ExitCode.Compile);
      }
      // Entry-flow resolution failures are about the source, not the host.
      console.error(errorMessage(error));
      process.exit(ExitCode.Compile);
    }

    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    console.log(formatPlan(report));
  },
});
