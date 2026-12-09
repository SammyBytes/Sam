/** Raised when the `.sb` file passed to `sam run` does not exist. */
export class MissingSourceFileError extends Error {
  constructor(displayPath: string) {
    super(`File not found: ${displayPath}`);
    this.name = "MissingSourceFileError";
  }
}

/**
 * Reads the `.sb` source file.
 *
 * @param sourcePath - Absolute path to read.
 * @param displayPath - Path as typed by the user, used in the error.
 * @throws {@link MissingSourceFileError} when the file does not exist.
 */
export async function readSource(
  sourcePath: string,
  displayPath: string,
): Promise<string> {
  const file = Bun.file(sourcePath);
  if (!(await file.exists())) {
    throw new MissingSourceFileError(displayPath);
  }
  return file.text();
}

/**
 * Reads stdin only when the flow has no positional arguments and stdin is piped.
 *
 * @param flowArgs - Positional arguments already extracted.
 * @returns The piped text, or `undefined` for a terminal.
 */
export async function readPipedStdin(
  flowArgs: string[],
): Promise<string | undefined> {
  if (flowArgs.length > 0 || process.stdin.isTTY) {
    return undefined;
  }
  return Bun.stdin.text();
}
