/** The severity of a diagnostic, ordered from most to least urgent. */
export const DIAGNOSTIC_SEVERITIES = [
  "error",
  "warning",
  "info",
  "hint",
] as const;

/** The severity of a diagnostic. */
export type DiagnosticSeverity = (typeof DIAGNOSTIC_SEVERITIES)[number];

/**
 * A location in a source file.
 *
 * @remarks
 * Lines and columns are 1-based. Columns count UTF-16 code units, matching
 * JavaScript string indexing and the LSP default encoding.
 */
export interface SourcePosition {
  /** 1-based line. */
  line: number;
  /** 1-based column in UTF-16 code units. */
  column: number;
}

/**
 * A half-open range in a source file.
 *
 * @remarks
 * `start` is inclusive and `end` is exclusive, so a zero-width span has
 * `end === start`.
 */
export interface SourceSpan {
  start: SourcePosition;
  /** Exclusive end. */
  end: SourcePosition;
}

/** A secondary location that helps explain a diagnostic. */
export interface RelatedInformation {
  message: string;
  span?: SourceSpan;
  /** Only when the location lives in another file. */
  file?: string;
}

/**
 * One problem found while analyzing Sam source.
 *
 * @remarks
 * A diagnostic carries no file: the containing {@link DiagnosticFile} owns it.
 * That keeps the value reusable by the CLI and the LSP.
 */
export interface Diagnostic {
  /** Stable identifier, e.g. `syntax/unexpected-token` or `lint/literal-secret`. */
  code: string;
  severity: DiagnosticSeverity;
  /** One sentence. Never embeds line or column. */
  message: string;
  /** Primary location. Omitted for file-level findings. */
  span?: SourceSpan;
  /** Optional actionable suggestion. */
  help?: string;
  related?: readonly RelatedInformation[];
}

/** Diagnostics produced for one file. */
export interface DiagnosticFile {
  file: string;
  diagnostics: readonly Diagnostic[];
}

/** Counts per severity. */
export interface DiagnosticSummary {
  error: number;
  warning: number;
  info: number;
  hint: number;
}

/** The versioned envelope emitted by `sam check --json`. */
export interface DiagnosticReport {
  version: 1;
  files: readonly DiagnosticFile[];
  summary: DiagnosticSummary;
}
