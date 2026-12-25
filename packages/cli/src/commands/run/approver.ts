import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import type { Approver } from "@sam-lang/runtime";

export interface Terminal {
  input: Readable & { isTTY?: boolean };
  output: Writable & { isTTY?: boolean };
}

/**
 * Asks the person at the terminal, on stderr so stdout stays the flow's result.
 *
 * @returns `undefined` when nobody is there to answer, which makes `approve` deny.
 */
export function terminalApprover({ input, output }: Terminal = { input: process.stdin, output: process.stderr }): Approver | undefined {
  if (!input.isTTY || !output.isTTY) return undefined;

  return async ({ message, data }, signal) => {
    // not every set of Node types declares the events of an Interface
    const lines = createInterface({ input, output }) as ReturnType<typeof createInterface> & {
      once(event: "close" | "SIGINT", listener: () => void): unknown;
    };
    // Ctrl+C means stop the run, not "no, carry on"
    lines.once("SIGINT", () => process.kill(process.pid, "SIGINT"));
    try {
      const answer = await new Promise<string>((resolve) => {
        lines.once("close", () => resolve(""));
        signal?.addEventListener("abort", () => resolve(""), { once: true });
        lines.question(`\nsam: ${message}\n${data}\napprove? [y/N] `, resolve);
      });
      return /^(y|yes|s|si|sí)$/i.test(answer.trim());
    } finally {
      lines.close();
    }
  };
}
