// The real Sam parser, the same one `sam check` runs, for the playground.
import { tokenize } from "../../../../packages/compiler/src/lexer";
import { Parser } from "../../../../packages/compiler/src/parser";

/** The first problem in the program, or null when it reads well. */
export function problem(source: string): string | null {
  try {
    new Parser(tokenize(source)).parse();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
