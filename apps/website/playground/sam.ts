// The real Sam checker, bundled for the page's playground.
import { tokenize } from "../../../packages/compiler/src/lexer";
import { Parser } from "../../../packages/compiler/src/parser";

export function check(source: string): { line: number; column: number; message: string }[] {
  try {
    new Parser(tokenize(source)).parse();
    return [];
  } catch (e) {
    const d = (e as any).diagnostic ?? e;
    return [{ line: d.line ?? d.range?.start?.line ?? 0, column: d.column ?? d.range?.start?.column ?? 0, message: d.message ?? String(e) }];
  }
}
(globalThis as any).samCheck = check;
