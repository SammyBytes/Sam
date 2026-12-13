import { defineCommand } from "citty";
import { resolve } from "node:path";
import { formatSource } from "@sam-lang/formatter";
import { ExitCode } from "../exitCodes";
import { MissingSourceFileError, readSource } from "./run/input";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default defineCommand({
  meta: {
    name: "fmt",
    description: "Format a .sb source file in place",
  },
  args: {
    file: {
      type: "positional",
      description: "Path to the .sb source file",
      required: true,
    },
    check: {
      type: "boolean",
      description: "Exit 1 when the file is not formatted, without writing",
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

    let formatted: string;
    try {
      formatted = formatSource(source);
    } catch (error) {
      console.error(errorMessage(error));
      process.exit(ExitCode.Compile);
    }

    if (args.check) {
      if (formatted !== source) {
        console.error(`Unformatted: ${args.file}`);
        process.exit(1);
      }
      return;
    }

    if (formatted !== source) {
      await Bun.write(sourcePath, formatted);
    }
  },
});
