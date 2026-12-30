/** Flags of `sam run` whose value is the next token. */
const WITH_VALUE = new Set([
  "--flow", "-f",
  "--token-limit", "--tokenLimit",
  "--on-token-limit", "--onTokenLimit",
  "--dry-run-check", "--dryRunCheck",
  "--dry-run-agent", "--dryRunAgent",
  "--dry-run-api", "--dryRunApi",
  "--dry-run-approve", "--dryRunApprove",
]);

/** Flags that take no value, or carry it after `=`. */
const SWITCHES = new Set(["--report", "--json", "--events", "--events-verbose", "--reveal", "--no-stdin", "--args-stdin", "--approve-stdin", "--dry-run"]);

/**
 * Extracts the values that belong to the flow from the raw CLI arguments.
 *
 * @param rawArgs - Arguments as received by Citty, including `--flow`.
 * @param fileArg - The source file, already consumed as the command input.
 * @returns Values to pass to the flow, in order.
 */
export function extractFlowArgs(rawArgs: string[], fileArg: string): string[] {
  const separatorIndex = rawArgs.indexOf("--");
  if (separatorIndex !== -1) {
    return rawArgs.slice(separatorIndex + 1);
  }

  const extracted: string[] = [];
  let fileConsumed = false;

  for (let i = 0; i < rawArgs.length; i++) {
    const token = rawArgs[i]!;
    const flag = token.split("=", 1)[0]!;
    if (WITH_VALUE.has(flag)) {
      if (flag === token) i++;
      continue;
    }
    if (SWITCHES.has(flag)) continue;
    if (!fileConsumed && token === fileArg) {
      fileConsumed = true;
      continue;
    }
    extracted.push(token);
  }

  return extracted;
}
