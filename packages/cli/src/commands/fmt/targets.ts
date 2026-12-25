import { isUiFile } from "@sam-lang/compiler";
import { readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { MissingSourceFileError } from "../run/input";

/** Directories never walked, even if they contain `.sb` files. */
const SKIPPED_DIRECTORIES = new Set(["node_modules", "dist"]);

/**
 * Expands a CLI path into the `.sb` files to format.
 *
 * @remarks
 * A file is returned as-is. A directory is walked recursively in sorted order
 * so runs are deterministic. Hidden directories (`.git`, `.cache`, ...) and
 * build/dependency directories are skipped. Symlinks are not followed, which
 * keeps the walk finite.
 *
 * @param pathArg - Path typed by the user, absolute or relative.
 * @returns Absolute paths in deterministic order.
 * @throws {@link MissingSourceFileError} when the path does not exist.
 */
export async function resolveFormatTargets(
  pathArg: string,
): Promise<string[]> {
  const absolute = resolve(pathArg);

  let info;
  try {
    info = await stat(absolute);
  } catch {
    throw new MissingSourceFileError(pathArg);
  }

  // a drawing keeps the shape Studio writes it in
  if (info.isFile()) return isUiFile(absolute) ? [] : [absolute];
  if (!info.isDirectory()) throw new MissingSourceFileError(pathArg);

  return collectSbFiles(absolute);
}

async function collectSbFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      if (isSkippedDirectory(entry.name)) continue;
      files.push(...(await collectSbFiles(path)));
      continue;
    }

    if (entry.isFile() && entry.name.endsWith(".sb") && !isUiFile(entry.name)) {
      files.push(path);
    }
  }

  return files;
}

function isSkippedDirectory(name: string): boolean {
  return name.startsWith(".") || SKIPPED_DIRECTORIES.has(name);
}
