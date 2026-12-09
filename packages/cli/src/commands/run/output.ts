/** A failed `Result` as produced by the runtime. */
function isFailedResult(
  value: unknown,
): value is { ok: false; error: unknown } {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    (value as { ok: unknown }).ok === false
  );
}

/**
 * Prints a flow result using the CLI contract.
 *
 * @remarks
 * - A failed `Result` prints its error as JSON and sets exit code `1`.
 * - A string prints raw, so it can be piped.
 * - Any other value prints indented JSON.
 *
 * @param result - Value returned by the entry flow.
 */
export function reportResult(result: unknown): void {
  if (isFailedResult(result)) {
    console.error(JSON.stringify(result.error, null, 2));
    process.exitCode = 1;
    return;
  }

  if (typeof result === "string") {
    console.log(result);
    return;
  }

  if (result !== undefined) {
    console.log(JSON.stringify(result, null, 2));
  }
}
