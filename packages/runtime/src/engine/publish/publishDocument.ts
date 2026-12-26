import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { err, ok } from "../../result";
import type { DocumentCapabilityConfig } from "../capabilities";
import { throughLink } from "../worktree/directoryCopies";
import { isAgentConfigPath, isSensitivePath, normalizeWritePath } from "../worktree/writeScope";
import { denied, type Confirm, type PublishOutcome, type PublishText } from "./destination";

/**
 * Writes the title and body as a Markdown file in the project. The file stays on
 * this machine, so values marked `sensitive` are written as they are.
 */
export async function publishDocument(
  host: { workspace?: string; confirm: Confirm; requireApproval?: boolean },
  document: DocumentCapabilityConfig,
  text: PublishText,
  signal?: AbortSignal,
): Promise<PublishOutcome> {
  const actor = `publish ${document.name}`;
  const refuse = (message: string): PublishOutcome => err({ code: "CAPABILITY_ERROR", agentName: actor, capability: document.name, message });

  const root = resolve(host.workspace ?? process.cwd());
  const file = normalizeWritePath(document.path ?? "");
  // the compiler checks this too; a hand-written capability must not get further
  const unsafe = !file.endsWith(".md") || file.startsWith("/") || file.split("/").includes("..") || isSensitivePath(file) || isAgentConfigPath(file);
  if (unsafe || throughLink(root, file)) return refuse(`document '${document.name}' cannot write '${file}': it must be a .md file of the project that is not sensitive or a link.`);

  if (document.approve || host.requireApproval) {
    if (!(await host.confirm(`Publish '${document.name}'?`, { file, title: text.title, body: text.body }, signal))) return denied(document.name);
  }

  try {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), `# ${text.title.replace(/\s+/g, " ").trim()}\n\n${text.body}\n`);
  } catch (error) {
    return refuse(`Could not write '${file}': ${error instanceof Error ? error.message : String(error)}`);
  }
  return ok({ location: file });
}
