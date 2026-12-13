import type { Diagnostic } from "@sam-lang/diagnostics";
import {
  scanDirectives,
  type IgnoreDirective,
} from "../lexer/directives";
import { matchesDiagnosticCode } from "./codes";

/** A directive that suppresses diagnostics on one line. */
export type SuppressionDirective = IgnoreDirective;

/**
 * Reads `@ignore(...)` directives from source.
 *
 * @remarks
 * A trailing directive applies to the line that contains it. A directive alone
 * on its line applies to the next line:
 *
 * ```sb
 * api_key: "literal" @ignore(lint/literal-secret)
 *
 * @ignore(lint/hardcoded-model)
 * model: "gpt-test"
 * ```
 *
 * Markers inside strings, templates and `//` comments are ignored. A directive
 * without codes is ignored instead of suppressing everything.
 *
 * @param source - Full `.sb` source, with directives still present.
 * @returns Directives in source order.
 */
export function parseSuppressions(source: string): SuppressionDirective[] {
  return scanDirectives(source).directives.filter(
    (directive) => directive.codes.length > 0,
  );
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
    const target = directive.standalone ? directive.line + 1 : directive.line;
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
