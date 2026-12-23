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
    if (token === "--flow" || token === "-f") {
      i++;
      continue;
    }
    if (token.startsWith("--flow=") || token.startsWith("-f=")) {
      continue;
    }
    if (token === "--token-limit" || token === "--tokenLimit" || token === "--on-token-limit" || token === "--onTokenLimit") {
      i++;
      continue;
    }
    if (/^--(on-token-limit|onTokenLimit|token-limit|tokenLimit)=/.test(token)) {
      continue;
    }
    if (token === "--report" || token.startsWith("--report=")) {
      continue;
    }
    if (token === "--json" || token.startsWith("--json=")) {
      continue;
    }
    if (
      token === "--events" ||
      token === "--events-verbose" ||
      token === "--no-stdin"
    ) {
      continue;
    }
    if (token === "--dry-run" || token.startsWith("--dry-run=")) {
      continue;
    }
    if (token === "--dry-run-check" || token === "--dry-run-agent") {
      i++;
      continue;
    }
    if (
      token.startsWith("--dry-run-check=") ||
      token.startsWith("--dry-run-agent=")
    ) {
      continue;
    }
    if (!fileConsumed && token === fileArg) {
      fileConsumed = true;
      continue;
    }
    extracted.push(token);
  }

  return extracted;
}
