import type {
  Diagnostic,
  RelatedInformation,
  SourceSpan,
} from "./types";

/** Options for {@link formatDiagnostic}. */
export interface FormatDiagnosticOptions {
  /** File name or path to prefix the location with. */
  file?: string;
  /** Include `related` notes. Defaults to `true`. */
  includeRelated?: boolean;
}

/**
 * Formats one diagnostic as deterministic plain text.
 *
 * @remarks
 * The output is one headline plus optional `help` and `note` lines. Colors are
 * the host's responsibility. When `span` is absent, only the file is shown.
 *
 * @param diagnostic - Diagnostic to render.
 * @param options - File and related-information options.
 * @returns Human-readable text without a trailing newline.
 *
 * @example
 * ```ts
 * formatDiagnostic(diagnostic, { file: "review.sb" });
 * // review.sb:3:5: error [syntax/unexpected-token]: Unexpected token '}'
 * ```
 */
export function formatDiagnostic(
  diagnostic: Diagnostic,
  options: FormatDiagnosticOptions = {},
): string {
  const location = formatLocation(options.file, diagnostic.span);
  const lines = [
    `${location}${diagnostic.severity} [${diagnostic.code}]: ${diagnostic.message}`,
  ];

  if (diagnostic.help) lines.push(`  help: ${diagnostic.help}`);

  if (options.includeRelated !== false) {
    for (const related of diagnostic.related ?? []) {
      lines.push(`  note: ${formatRelated(related)}`);
    }
  }

  return lines.join("\n");
}

/**
 * Returns a new array ordered by position, code and message.
 *
 * @remarks
 * Diagnostics without a span sort before located ones. The input is not
 * mutated.
 *
 * @param diagnostics - Diagnostics to order.
 * @returns A deterministic copy.
 */
export function sortDiagnostics(
  diagnostics: readonly Diagnostic[],
): Diagnostic[] {
  return [...diagnostics].sort(compareDiagnostics);
}

function formatLocation(
  file: string | undefined,
  span: SourceSpan | undefined,
): string {
  const coordinates = span
    ? `${span.start.line}:${span.start.column}`
    : undefined;

  if (file && coordinates) return `${file}:${coordinates}: `;
  if (file) return `${file}: `;
  if (coordinates) return `${coordinates}: `;
  return "";
}

function formatRelated(related: RelatedInformation): string {
  const file = related.file ? `${related.file}: ` : "";
  const coordinates = related.span
    ? ` (${related.span.start.line}:${related.span.start.column})`
    : "";
  return `${file}${related.message}${coordinates}`;
}

function compareDiagnostics(a: Diagnostic, b: Diagnostic): number {
  return (
    compareNumber(a.span?.start.line ?? 0, b.span?.start.line ?? 0) ||
    compareNumber(a.span?.start.column ?? 0, b.span?.start.column ?? 0) ||
    a.code.localeCompare(b.code) ||
    a.message.localeCompare(b.message)
  );
}

function compareNumber(a: number, b: number): number {
  return a === b ? 0 : a < b ? -1 : 1;
}
