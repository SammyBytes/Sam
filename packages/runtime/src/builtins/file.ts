import { readFileSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";

/** Maximum size of a file read with `file()`, in bytes. */
export const MAX_FILE_BYTES = 1024 * 1024;

/** `.env`, `.envrc`, `*.env` and their variants, but not the examples committed for people to copy. */
const ENV_FILE = /^(?!.*\.(example|sample|template)$)(\.env(rc)?(\..*)?|(?!(example|sample|template)\.env$).+\.env)$/i;

/** Raised when `file()` cannot read a path inside the workspace. */
export class FileReadError extends Error {
  constructor(message: string) {
    super(`FileReadError: ${message}`);
    this.name = "FileReadError";
  }
}

function assertRelativePath(filePath: string): void {
  if (!filePath.trim()) {
    throw new FileReadError("'file' path cannot be empty.");
  }
  if (filePath.includes("\0")) {
    throw new FileReadError("'file' path contains an invalid NUL character.");
  }
  if (
    isAbsolute(filePath) ||
    /^[A-Za-z]:[\\/]/.test(filePath) ||
    filePath.startsWith("\\\\")
  ) {
    throw new FileReadError(
      `'file' path must be relative to the workspace, got '${filePath}'.`,
    );
  }
}

function assertInsideBase(baseDir: string, targetPath: string): void {
  const relativePath = relative(baseDir, targetPath);
  const escapesBase =
    relativePath === ".." ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath);

  if (relativePath === "" || escapesBase) {
    throw new FileReadError(
      `'file' path must resolve inside the workspace, got '${targetPath}'.`,
    );
  }
}

/**
 * Reads a UTF-8 text file relative to a workspace.
 *
 * @remarks
 * The path must be relative and must resolve inside `workspace`, symlinks
 * included. Files above {@link MAX_FILE_BYTES} are rejected. The function is
 * used by the `file("...")` builtin; the generated flow never receives an
 * ambient current directory.
 *
 * @param filePath - Relative path inside the workspace.
 * @param workspace - Absolute workspace directory.
 * @returns The file contents as UTF-8 text, without a leading BOM.
 *
 * @throws {@link FileReadError} when the workspace is missing, the path leaves
 * the workspace, the file does not exist or it exceeds the size limit.
 */
export function readWorkspaceFile(
  filePath: string,
  workspace: string | undefined,
): string {
  if (!workspace) {
    throw new FileReadError(
      "'file' requires a workspace. Pass { workspace } to createRuntime.",
    );
  }

  assertRelativePath(filePath);

  let baseDir: string;
  try {
    baseDir = realpathSync(resolve(workspace));
  } catch {
    throw new FileReadError(`Workspace '${workspace}' does not exist.`);
  }

  let realPath: string;
  try {
    realPath = realpathSync(resolve(baseDir, filePath));
  } catch {
    throw new FileReadError(
      `Cannot read '${filePath}': file not found inside the workspace.`,
    );
  }

  assertInsideBase(baseDir, realPath);
  // both names: a link to such a file is refused, and so is such a file that is a link
  if (ENV_FILE.test(basename(filePath)) || ENV_FILE.test(basename(realPath))) {
    throw new FileReadError(`'${filePath}' holds environment variables, which a flow cannot read.`);
  }

  const stats = statSync(realPath);
  if (!stats.isFile()) {
    throw new FileReadError(`'${filePath}' is not a regular file.`);
  }
  if (stats.size > MAX_FILE_BYTES) {
    throw new FileReadError(
      `'${filePath}' exceeds the ${MAX_FILE_BYTES}-byte limit.`,
    );
  }

  const bytes = readFileSync(realPath);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(
      new Uint8Array(bytes),
    );
  } catch {
    throw new FileReadError(`'${filePath}' is not valid UTF-8 text.`);
  }

  return text.replace(/^\uFEFF/, "");
}
