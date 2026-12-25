import type { z } from "zod";
import { err, ok, type Result } from "../result";
import type { Protector } from "./protector";
import { sensitiveValues } from "./sensitive";
import { createVault, escape } from "./vault";

/** Everything between a run's data and its models. */
export interface DataGuard {
  /** Remembers the marked values of data that entered the run. */
  learn(schema: z.ZodTypeAny | undefined, value: unknown): void;
  /** The text a model may receive. An error means nothing may be sent. */
  outbound(text: string): Promise<Result<string, string>>;
  restore<T>(value: T): T;
  /** A value as text with marked data hidden, for records. */
  hideText(value: unknown): string;
}

export function createDataGuard(protector?: Protector): DataGuard {
  const vault = createVault();

  /** Takes over the tool's replacements, renaming placeholders that are already in use. */
  const adopt = (answer: Awaited<ReturnType<Protector>>, sent: string): Result<string, string> => {
    const renames = new Map<string, string>();
    for (const [placeholder, value] of Object.entries(answer.replacements ?? {})) {
      const used = vault.add("data", value, placeholder);
      if (used === placeholder) continue;
      // renaming it would also rename the value that already had it
      if (sent.includes(placeholder)) return err("The data protector reused a placeholder that stands for another value.");
      renames.set(placeholder, used);
    }
    // all at once, so one rename cannot feed the next
    const pattern = new RegExp([...renames.keys()].map(escape).join("|"), "g");
    return ok(renames.size === 0 ? answer.text : answer.text.replace(pattern, (match) => renames.get(match)!));
  };

  return {
    learn(schema, value) {
      if (!schema) return;
      for (const found of sensitiveValues(schema, value)) vault.add(found.field, found.value);
    },

    async outbound(text) {
      const hidden = vault.hide(text);
      if (!protector) return ok(hidden);
      try {
        return adopt(await protector(hidden), hidden);
      } catch (error) {
        // the reason only: the text must not travel in an error
        return err(error instanceof Error && error.message.startsWith("The data protector") ? error.message : "The data protector gave no usable answer.");
      }
    },

    restore: (value) => vault.restore(value),

    hideText: (value) => vault.hide(typeof value === "string" ? value : (JSON.stringify(value) ?? "")),
  };
}
