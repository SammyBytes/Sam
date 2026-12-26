/**
 * `vcs { provider: directory }`: the run's shared copy without git.
 *
 * @remarks
 * The project folder is copied once per run and the agents work there. Every file is known by the hash of its
 * content, and the content itself is kept in `.sam/copies/<id>/objects`, so what each agent changed can be told,
 * undone, reviewed and applied. What can be applied is what the agents' turns recorded: whatever else is found in the
 * copy, such as what a check wrote, is only reported as pending. The project is only written to by {@link applyCopy},
 * which refuses when a file it would replace has changed since the copy was made. There is no history and there are no
 * branches.
 */
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import { lineDiff } from "./lineDiff";
import { INSTALLED, live, mirror, type SharedTurn } from "./sharedWorktree";
import { isAgentConfigPath, isSensitivePath } from "./writeScope";

/** Never copied: other tools' records, and build output. Installed dependencies are linked, not copied. */
const SKIPPED = new Set([".git", ".sam", ".sam-studio", "target", "__pycache__"]);
const MOST_FILES = 20_000;
const MOST_BYTES = 500 * 1024 * 1024;
const MOST_DIFF = 200_000;

/** Relative path (with `/`) to what the file holds. */
type Manifest = Record<string, { hash: string; exec?: boolean }>;

interface CopyRecord {
  version: 1;
  id: string;
  /** Where the agents work. */
  path: string;
  /** What the project held when the copy was made. */
  base: Manifest;
  /** What the copy holds after the last agent whose work was kept. */
  head: Manifest;
  steps: { agent: string; files: string[] }[];
}

/** A copy as it is shown to whoever reviews it. */
export interface CopyInfo {
  path: string;
  branch: string;
  base: string;
  commits: string[];
  files: { path: string; status: "A" | "M" | "D"; added: number; removed: number }[];
  steps: { agent: string; files: string[] }[];
  pending: string[];
}

const realpath = (folder: string): string => realpathSync.native(folder);
const bytes = (file: string) => new Uint8Array(readFileSync(file));
const storeOf = (root: string) => path.join(root, ".sam", "copies");
const recordFile = (root: string, id: string) => path.join(storeOf(root), id, "copy.json");
const objectFile = (root: string, id: string, hash: string) => path.join(storeOf(root), id, "objects", hash);

const hashOf = (content: Uint8Array): string => new Bun.CryptoHasher("sha256").update(content).digest("hex");

/** Secrets stay out of the copy. CI definitions are sensitive to write, not secret: agents may read them. */
const isSecret = (file: string): boolean => isSensitivePath(file) && !file.startsWith(".github/");

/** Every file under `folder`, and where installed dependencies are. Links are not followed. */
function walk(folder: string): { files: string[]; installed: string[] } {
  const files: string[] = [];
  const installed: string[] = [];
  const visit = (relative: string) => {
    for (const entry of readdirSync(path.join(folder, relative), { withFileTypes: true })) {
      const at = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (INSTALLED.has(entry.name)) installed.push(at);
        else if (!SKIPPED.has(entry.name)) visit(at);
      } else if (entry.isFile()) files.push(at);
      // stop here: a whole home folder would take long to walk before being refused
      if (files.length > MOST_FILES) throw new Error(`the folder has more than ${MOST_FILES} files`);
    }
  };
  visit("");
  return { files: files.sort(), installed };
}

/** What `folder` holds now; with `store`, the content is kept too. */
function snapshot(folder: string, files: string[], store?: (hash: string, content: Uint8Array) => void): Manifest {
  let size = 0;
  const manifest: Manifest = {};
  for (const file of files) {
    const full = path.join(folder, file);
    const info = statSync(full);
    size += info.size;
    if (size > MOST_BYTES) throw new Error(`the folder holds more than ${MOST_BYTES / 1024 / 1024} MB`);
    const content = bytes(full);
    const hash = hashOf(content);
    store?.(hash, content);
    manifest[file] = info.mode & 0o111 ? { hash, exec: true } : { hash };
  }
  return manifest;
}

function keep(root: string, id: string) {
  mkdirSync(path.join(storeOf(root), id, "objects"), { recursive: true });
  return (hash: string, content: Uint8Array) => {
    const file = objectFile(root, id, hash);
    if (!existsSync(file)) writeFileSync(file, content);
  };
}

/** The paths that are not the same in both, sorted. */
const changedBetween = (from: Manifest, to: Manifest): string[] =>
  [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((file) => from[file]?.hash !== to[file]?.hash).sort();

function put(folder: string, file: string, content: Uint8Array, exec?: boolean): void {
  const to = path.join(folder, file);
  mkdirSync(path.dirname(to), { recursive: true });
  writeFileSync(to, content);
  if (exec) chmodSync(to, 0o755);
}

/** Puts the copy back to `to`, dropping whatever else is in it. */
function restore(root: string, record: CopyRecord, to: Manifest): void {
  const now = snapshot(record.path, walk(record.path).files);
  for (const file of changedBetween(now, to)) {
    const wanted = to[file];
    if (!wanted) rmSync(path.join(record.path, file), { force: true });
    else put(record.path, file, bytes(objectFile(root, record.id, wanted.hash)), wanted.exec);
  }
}

function write(root: string, record: CopyRecord): void {
  const file = recordFile(root, record.id);
  writeFileSync(`${file}.new`, JSON.stringify(record));
  renameSync(`${file}.new`, file);
}

function records(root: string): CopyRecord[] {
  if (!existsSync(storeOf(root))) return [];
  return readdirSync(storeOf(root)).sort().flatMap((id) => {
    try {
      const record = JSON.parse(readFileSync(recordFile(root, id), "utf8")) as CopyRecord;
      return record.version === 1 && record.id === id ? [record] : [];
    } catch {
      return [];
    }
  });
}

/** The copies of the runs of one process. */
export class DirectoryCopies {
  private readonly copies = new Map<string, { repoRoot: string; worktreePath: string; branch: string; record: CopyRecord }>();
  private queue: Promise<void> = Promise.resolve();

  /** Waits until no other agent is using the copy, creating it on first use. */
  async turn(agentName: string, workspace: string, options: { writes: boolean }): Promise<Result<SharedTurn, AgentError>> {
    let release!: () => void;
    const mine = new Promise<void>((resolve) => (release = resolve));
    const before = this.queue;
    this.queue = before.then(() => mine);
    await before;

    const fail = (why: string, code: "WORKSPACE_NOT_FOUND" | "WORKTREE_CREATION_FAILED" = "WORKTREE_CREATION_FAILED"): Result<SharedTurn, AgentError> => {
      release();
      return err({ code, agentName, workspace, message: `Failed to copy the folder for agent '${agentName}': ${why}` } as AgentError);
    };
    if (!existsSync(workspace)) return fail(`'${path.resolve(workspace)}' does not exist.`, "WORKSPACE_NOT_FOUND");

    try {
      const root = realpath(workspace);
      let copy = this.copies.get(root);
      if (!copy) {
        const record = this.create(root);
        copy = { repoRoot: root, worktreePath: record.path, branch: `sam/run-${record.id}`, record };
        this.copies.set(root, copy);
        live.add(this.copies);
      }
      const { record } = copy;
      // whatever a check left behind is not the next agent's doing
      restore(root, record, record.head);
      let finished = false;
      return ok({
        workspace: record.path,
        worktreePath: record.path,
        branch: copy.branch,
        baseCommit: "",
        changedPaths: () => changedBetween(record.head, snapshot(record.path, walk(record.path).files)),
        finish: (keepIt: boolean) => {
          if (finished) return;
          finished = true;
          try {
            if (keepIt && options.writes) {
              const head = snapshot(record.path, walk(record.path).files, keep(root, record.id));
              const files = changedBetween(record.head, head);
              if (files.length) {
                record.head = head;
                record.steps.push({ agent: agentName, files });
                write(root, record);
              }
            } else restore(root, record, record.head);
          } finally {
            release();
          }
        },
      });
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  }

  private create(root: string): CopyRecord {
    const id = `${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
    const target = path.join(realpath(os.tmpdir()), `sam-copy-${crypto.randomUUID()}`);
    mkdirSync(target, { recursive: true });
    try {
      const { files, installed } = walk(root);
      const wanted = files.filter((file) => !isSecret(file));
      mkdirSync(storeOf(root), { recursive: true });
      // git, where there is one, must not pick these records up
      writeFileSync(path.join(root, ".sam", ".gitignore"), "*\n");
      const base = snapshot(root, wanted, keep(root, id));
      for (const [file, { hash, exec }] of Object.entries(base)) put(target, file, bytes(objectFile(root, id, hash)), exec);
      for (const folder of installed) mirror(path.join(root, folder), path.join(target, folder), root, target);
      const record: CopyRecord = { version: 1, id, path: target, base, head: base, steps: [] };
      write(root, record);
      return record;
    } catch (error) {
      rmSync(target, { recursive: true, force: true });
      rmSync(path.join(storeOf(root), id), { recursive: true, force: true });
      throw error;
    }
  }

  /** Stops pointing checks at the copies. The copies themselves stay on disk. */
  dispose(): void {
    live.delete(this.copies);
  }
}

function contentOf(root: string, record: CopyRecord, manifest: Manifest, file: string): Uint8Array {
  const entry = manifest[file];
  return entry ? bytes(objectFile(root, record.id, entry.hash)) : new Uint8Array();
}

/** What the person is shown and may apply. A file named in `leaveOut` counts only if the project already had it. */
const changesOf = (record: CopyRecord, leaveOut: string[]): string[] =>
  changedBetween(record.base, record.head).filter((file) => !leaveOut.includes(file) || file in record.base);

export function listCopies(project: string, leaveOut: string[] = []): CopyInfo[] {
  const root = realpath(project);
  return records(root).map((record) => ({
    path: record.path,
    branch: `sam/run-${record.id}`,
    base: "folder",
    commits: record.steps.map((step) => `sam: ${step.agent}`).reverse(),
    steps: record.steps.map((step) => ({ agent: step.agent, files: step.files.filter((file) => !leaveOut.includes(file) || file in record.base) })),
    pending: existsSync(record.path) ? changedBetween(record.head, snapshot(record.path, walk(record.path).files)).filter((file) => !leaveOut.includes(file)) : [],
    files: changesOf(record, leaveOut).map((file) => {
      const { added, removed } = lineDiff(contentOf(root, record, record.base, file), contentOf(root, record, record.head, file));
      return { path: file, status: !record.base[file] ? "A" : !record.head[file] ? "D" : "M", added, removed };
    }),
  }));
}

function find(root: string, copy: string): CopyRecord {
  const found = records(root).find((record) => record.path === copy);
  if (!found) throw new Error("That copy is no longer there.");
  return found;
}

export function copyDiff(project: string, copy: string, file: string): string {
  const root = realpath(project);
  const record = find(root, copy);
  if (!changesOf(record, []).includes(file)) throw new Error("That file has no changes.");
  const { text } = lineDiff(contentOf(root, record, record.base, file), contentOf(root, record, record.head, file));
  return text.length > MOST_DIFF ? `${text.slice(0, MOST_DIFF)}\n…` : text;
}

/** A path inside the project that reaches outside it through a link is never written. */
export function throughLink(root: string, file: string): boolean {
  let at = root;
  for (const part of file.split("/")) {
    at = path.join(at, part);
    try {
      if (lstatSync(at).isSymbolicLink()) return true;
    } catch {
      return false;
    }
  }
  return false;
}

function drop(root: string, record: CopyRecord): void {
  // links are removed as links: what they point at is the project's own and stays
  rmSync(record.path, { recursive: true, force: true });
  rmSync(path.join(storeOf(root), record.id), { recursive: true, force: true });
}

/** Brings the copy's changes into the project, all or none, and removes the copy. */
export function applyCopy(project: string, copy: string, leaveOut: string[] = []): void {
  const root = realpath(project);
  const record = find(root, copy);
  const now = record.head;
  const files = changesOf(record, leaveOut);
  const refused = files.filter((file) => file.split("/").some((part) => part === ".." || part === "") || isSensitivePath(file) || isAgentConfigPath(file) || throughLink(root, file));
  if (refused.length) throw new Error(`These cannot be written: ${refused.join(", ")}.`);
  const theirs = files.filter((file) => {
    const full = path.join(root, file);
    const have = existsSync(full) ? hashOf(bytes(full)) : undefined;
    return have !== record.base[file]?.hash && have !== now[file]?.hash;
  });
  if (theirs.length) throw new Error(`These changed in your project after the run started: ${theirs.join(", ")}. Nothing was applied.`);
  // read everything before writing anything
  const writes = files.map((file) => ({ file, entry: now[file], content: now[file] ? contentOf(root, record, now, file) : undefined }));
  for (const { file, entry, content } of writes) {
    if (content) put(root, file, content, entry?.exec);
    else rmSync(path.join(root, file), { force: true });
  }
  drop(root, record);
}

export function discardCopy(project: string, copy: string): void {
  const root = realpath(project);
  drop(root, find(root, copy));
}
