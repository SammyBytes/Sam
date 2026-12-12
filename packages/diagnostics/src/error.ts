import { formatDiagnostic } from "./format";
import type { Diagnostic } from "./types";

/** Options for {@link DiagnosticError}. */
export interface DiagnosticErrorOptions {
  /** Original error, if this diagnostic wraps one. */
  cause?: unknown;
  /**
   * Human message override used while migrating existing callers.
   *
   * @remarks
   * When omitted, the message is `formatDiagnostic(diagnostic)`.
   */
  message?: string;
}

/**
 * An error that carries a structured {@link Diagnostic}.
 *
 * @remarks
 * Producers that currently throw `Error` can migrate to this type without
 * changing their callers twice: `message` stays human-readable and
 * `diagnostic` exposes the machine-readable data.
 */
export class DiagnosticError extends Error {
  readonly diagnostic: Diagnostic;

  constructor(
    diagnostic: Diagnostic,
    options: DiagnosticErrorOptions = {},
  ) {
    super(
      options.message ?? formatDiagnostic(diagnostic),
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "DiagnosticError";
    this.diagnostic = diagnostic;
  }
}

/**
 * Narrows an unknown value to {@link DiagnosticError}.
 *
 * @remarks
 * Checks the name as well as the class so a diagnostic that crossed a module
 * boundary is still recognized.
 */
export function isDiagnosticError(value: unknown): value is DiagnosticError {
  return (
    value instanceof DiagnosticError ||
    (typeof value === "object" &&
      value !== null &&
      (value as { name?: unknown }).name === "DiagnosticError" &&
      "diagnostic" in value)
  );
}
