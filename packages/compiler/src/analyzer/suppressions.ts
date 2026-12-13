import type { Diagnostic } from "@sam-lang/diagnostics";
import { matchesDiagnosticCode } from "./codes";

/** A parsed `// sam-ignore` directive. */
export interface SuppressionDirective {
  /** 1-based line that contains the comment. */
  line: number;
  /** Code patterns to suppress. */
  codes: string[];
  /** `true` when the directive applies to the next line instead of its own. */
  nextLine: boolean;
}

/**
 * Reads `// sam-ignore` and `// sam-ignore-next-line` directives from source.
 *
 * @remarks
 * Only real line comments are considered; markers inside strings and templates
 * are ignored. A directive without codes is ignored instead of suppressing
 * everything.
 *
 * @param source - Full `.sb` source, with comments still present.
 * @returns Directives in source order.
 */
export function parseSuppressions(source: string): SuppressionDirective[] {
  const directives: SuppressionDirective[] = [];

  for (const [line, comment] of extractLineComments(source)) {
    const match = /^sam-ignore(-next-line)?\b(.*)$/.exec(comment.trim());
    if (!match) continue;

    const codes = parseCodes(match[2] ?? "");
    if (codes.length === 0) continue;

    directives.push({
      line,
      codes,
      nextLine: match[1] === "-next-line",
    });
  }

  return directives;
}

/**
 * Removes diagnostics suppressed by an inline directive.
 *
 * @remarks
 * Only diagnostics with a span can be suppressed. The match is against the
 * span's start line. A directive can list several codes and each code may be an
 * exact code or a `lint/*` prefix.
 *
 * @param diagnostics - Diagnostics produced by the analyzer or compiler.
 * @param directives - Directives parsed from the same source.
 * @returns A new array without suppressed diagnostics.
 */
export function applySuppressions(
  diagnostics: readonly Diagnostic[],
  directives: readonly SuppressionDirective[],
): Diagnostic[] {
  const byLine = new Map<number, string[]>();

  for (const directive of directives) {
    const target = directive.nextLine ? directive.line + 1 : directive.line;
    byLine.set(target, [...(byLine.get(target) ?? []), ...directive.codes]);
  }

  return diagnostics.filter((diagnostic) => {
    const line = diagnostic.span?.start.line;
    if (line === undefined) return true;

    const patterns = byLine.get(line);
    if (!patterns) return true;

    return !patterns.some((pattern) =>
      matchesDiagnosticCode(pattern, diagnostic.code),
    );
  });
}

/** Parses a comma-separated code list. */
function parseCodes(raw: string): string[] {
  return raw
    .split(",")
    .map((code) => code.trim())
    .filter((code) => code.length > 0 && !code.startsWith("-"));
}

/**
 * Extracts line comments while ignoring quoted strings and templates.
 *
 * @remarks
 * A template literal can span lines; single- and double-quoted strings cannot.
 * Interpolation inside a template is treated as template text, which is safe:
 * it can only cause a directive to be missed, never a string to be mistaken for
 * a directive.
 */
function extractLineComments(source: string): Map<number, string> {
  const comments = new Map<number, string>();
  let line = 1;
  let quote: '"' | "'" | "`" | null = null;
  let escaped = false;

  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;

    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        quote = null;
      } else if (char === "\n") {
        if (quote !== "`") quote = null;
        line += 1;
      }
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }

    if (char === "/" && source[index + 1] === "/") {
      let end = source.indexOf("\n", index + 2);
      if (end === -1) end = source.length;
      comments.set(line, source.slice(index + 2, end));
      index = end - 1;
      continue;
    }

    if (char === "\n") line += 1;
  }

  return comments;
}
