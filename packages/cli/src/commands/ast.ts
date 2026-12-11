import { defineCommand } from "citty";
import { resolve } from "node:path";
import { Parser, tokenize } from "@sam-lang/compiler";
import { ExitCode } from "../exitCodes";
import { MissingSourceFileError, readSource } from "./run/input";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default defineCommand({
  meta: {
    name: "ast",
    description: "Inspect the parsed AST of a .sb file as JSON",
  },
  args: {
    file: {
      type: "positional",
      description: "Path to the .sb source file",
      required: true,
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

    try {
      const ast = new Parser(tokenize(source)).parse();
      console.log(JSON.stringify(ast, null, 2));
    } catch (error) {
      process.stderr.write(`${errorMessage(error)}\n`);
      process.exit(ExitCode.Compile);
    }
  },
});