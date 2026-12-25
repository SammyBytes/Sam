import { defineCommand } from "citty";
import { dirname, resolve } from "node:path";
import { generateCode, isUiFile, Parser, tokenize } from "@sam-lang/compiler";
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
    if (isUiFile(args.file)) {
      console.error(`${args.file} is a drawing, not a program: compile the .sb next to it.`);
      process.exit(ExitCode.Usage);
    }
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
      output = generateCode(ast, { sourceDir: dirname(sourcePath) });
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