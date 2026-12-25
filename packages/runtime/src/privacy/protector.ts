import { isSafeBaseUrl } from "@sam-lang/spec";
import { z } from "zod";
import { withoutSecrets } from "../engine/secrets";

const TIMEOUT_MS = 30_000;

/** The operator's own tool: an `https` URL, or a command with its arguments. */
export type ProtectorTarget = string | readonly string[];

const Answer = z.object({ text: z.string(), replacements: z.record(z.string(), z.string()).optional() });

export type Protector = (text: string) => Promise<z.infer<typeof Answer>>;

/**
 * Asks the operator's tool to replace what it finds in a text.
 *
 * It receives `{"text": "..."}` and answers `{"text": "...", "replacements": {"<placeholder>": "value"}}`.
 * Any failure throws: the caller must not send the original text instead.
 */
export function createProtector(target: ProtectorTarget): Protector {
  const ask = typeof target === "string" && target.includes("://") ? askUrl(target) : askCommand([target].flat());
  return async (text) => Answer.parse(JSON.parse(await ask(JSON.stringify({ text }))));
}

function askUrl(url: string): (input: string) => Promise<string> {
  if (!isSafeBaseUrl(url)) throw new Error("The data protector needs an https URL (http only on this machine).");
  return async (body) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`The data protector answered HTTP ${response.status}.`);
    return response.text();
  };
}

function askCommand(command: string[]): (input: string) => Promise<string> {
  return async (input) => {
    const child = Bun.spawn(command, {
      stdin: new Blob([input]),
      stdout: "pipe",
      stderr: "ignore",
      env: withoutSecrets(process.env),
      timeout: TIMEOUT_MS,
    });
    const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    if (code !== 0) throw new Error("The data protector command failed.");
    return output;
  };
}
