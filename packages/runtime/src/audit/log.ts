import { createHash } from "node:crypto";

export type AuditEntry = { kind: "run" | "agent" | "api" | "mcp" | "approval" | "publish" | "check" | "verify" | "write_refusal" | "retry" | "attempt" | "end" } & Record<string, unknown>;

export interface AuditLog {
  record(entry: AuditEntry): Promise<void>;
  /** Whether prompts, answers and bodies are stored, after data protection. */
  readonly content: boolean;
  /** Hash of the last entry. Kept elsewhere, it reveals a rewritten file. */
  head(): string;
}

export const GENESIS = "0".repeat(64);

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** The hash of a value, whatever it is. */
export function fingerprint(value: unknown): string {
  return sha256(typeof value === "string" ? value : (JSON.stringify(value) ?? ""));
}

/**
 * An append-only record where each entry carries the hash of the one before, so
 * an edit shows. Entries are written one at a time, in the order recorded.
 */
export function createAuditLog(append: (line: string) => Promise<void>, run: string, content = false): AuditLog {
  let previous = GENESIS;
  let sequence = 0;
  let queue: Promise<void> = Promise.resolve();

  const write = async (entry: AuditEntry): Promise<void> => {
    const body = { seq: sequence, time: new Date().toISOString(), run, ...entry, prev: previous };
    const hash = sha256(JSON.stringify(body));
    await append(`${JSON.stringify({ ...body, hash })}\n`);
    previous = hash;
    sequence++;
  };

  return {
    content,
    head: () => previous,
    record(entry) {
      // after a failed write every later one fails too: the run must not go on unrecorded
      queue = queue.then(() => write(entry));
      return queue;
    },
  };
}
