import { defineCommand } from "citty";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { ExitCode } from "../../exitCodes";
import {
  ENV_FILE,
  ENV_TEMPLATE,
  SOURCE_FILE,
  SOURCE_TEMPLATE,
} from "./template";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function failUsage(message: string): never {
  console.error(message);
  process.exit(ExitCode.Usage);
}

/** Path shown to the user: relative when inside cwd, absolute otherwise. */
function display(path: string): string {
  const relativePath = relative(process.cwd(), path);
  if (relativePath === "") return path;
  return relativePath.startsWith("..") ? path : relativePath;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export default defineCommand({
  meta: {
    name: "init",
    description: "Create a minimal .sb project with a runnable flow",
  },
  args: {
    directory: {
      type: "positional",
      description: "Directory to initialize (defaults to the current one)",
      required: false,
    },
  },
  async run({ args }) {
    const requested = args.directory ?? ".";
    const directory = resolve(requested);

    let directoryExists = false;
    try {
      const info = await stat(directory);
      if (!info.isDirectory()) {
        failUsage(`${requested} exists and is not a directory.`);
      }
      directoryExists = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        directoryExists = false;
      } else {
        console.error(errorMessage(error));
        process.exit(ExitCode.Internal);
      }
    }

    if (directoryExists) {
      const conflicts = await existingFiles(directory);
      if (conflicts.length > 0) {
        failUsage(
          `Refusing to overwrite: ${conflicts
            .map((file) => display(join(directory, file)))
            .join(", ")}.`,
        );
      }
    }

    try {
      await mkdir(directory, { recursive: true });
      await writeFile(
        join(directory, SOURCE_FILE),
        SOURCE_TEMPLATE,
        "utf8",
      );
      await writeFile(join(directory, ENV_FILE), ENV_TEMPLATE, "utf8");
    } catch (error) {
      console.error(`Could not initialize ${display(directory)}: ${errorMessage(error)}`);
      process.exit(ExitCode.Internal);
    }

    console.log(`Created ${display(join(directory, SOURCE_FILE))}`);
    console.log(`Created ${display(join(directory, ENV_FILE))}`);
    console.log(
      `Next: sam run ${display(join(directory, SOURCE_FILE))} "hello"`,
    );
  },
});

async function existingFiles(directory: string): Promise<string[]> {
  const found: string[] = [];
  for (const file of [SOURCE_FILE, ENV_FILE]) {
    if (await exists(join(directory, file))) found.push(file);
  }
  return found;
}
