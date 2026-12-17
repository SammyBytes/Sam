/**
 * Error thrown when the formatter's own output violates a formatting
 * invariant.
 *
 * @remarks
 * This is not a source error. The input already parsed successfully, so a
 * failure here means the printer produced invalid text or changed the program.
 * Callers should report it as an internal tool failure and must not write the
 * output.
 */
export class FormatterInvariantError extends Error {
  constructor(message: string, options: ErrorOptions = {}) {
    super(message, options);
    this.name = "FormatterInvariantError";
  }
}

/**
 * Compares two AST values while ignoring source spans.
 *
 * @param left - Original program AST.
 * @param right - AST parsed from the formatted output.
 * @returns `true` when both values are structurally identical.
 */
export function sameAst(left: unknown, right: unknown): boolean {
  if (left === right) return true;

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false;
    if (left.length !== right.length) return false;
    return left.every((item, index) => sameAst(item, right[index]));
  }

  if (isRecord(left) && isRecord(right)) {
    const leftKeys = astKeys(left);
    const rightKeys = astKeys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every(
      (key) => Object.hasOwn(right, key) && sameAst(left[key], right[key]),
    );
  }

  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** Keys that take part in AST equality; spans are deliberately excluded. */
function astKeys(value: Record<string, unknown>): string[] {
  return Object.keys(value).filter(
    (key) =>
      key !== "span" && !key.endsWith("Span") && value[key] !== undefined,
  );
}
