import { GENESIS, sha256 } from "./log";

export type Verification =
  | { ok: true; entries: number; head: string }
  | { ok: false; line: number; reason: string };

/**
 * Checks the chain of one audit file. Whoever can rewrite the whole file can
 * rebuild the chain: compare `head` with a copy kept elsewhere.
 */
export function verifyAudit(text: string): Verification {
  const lines = text.split("\n").filter((line) => line !== "");
  let previous = GENESIS;
  let last: Record<string, unknown> | undefined;

  for (const [index, line] of lines.entries()) {
    const fail = (reason: string): Verification => ({ ok: false, line: index + 1, reason });
    const entry = parse(line);
    if (!entry) return fail("is not an audit entry");

    const { hash, ...body } = entry;
    if (body.seq !== index) return fail("is out of order, so an entry is missing or repeated");
    if (body.prev !== previous) return fail("does not follow the entry before it");
    // the line itself too: a repeated key would be read one way by a person and another by the parser
    if (line !== JSON.stringify(entry) || hash !== sha256(JSON.stringify(body))) return fail("was changed");
    previous = hash as string;
    last = entry;
  }

  if (last?.kind !== "end") return { ok: false, line: lines.length, reason: "is the last one and the run did not finish: entries may be missing" };
  return { ok: true, entries: lines.length, head: previous };
}

function parse(line: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(line);
    return value !== null && typeof value === "object" ? value : undefined;
  } catch {
    return undefined;
  }
}
