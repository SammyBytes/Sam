import type { z } from "zod";
import { err, ok, type Result } from "../result";
import type { Protector } from "./protector";
import { sensitiveValues } from "./sensitive";
import { createVault } from "./vault";

/** Everything between a run's data and its models. */
export interface DataGuard {
  /** Remembers the marked values of data that entered the run. */
  learn(schema: z.ZodTypeAny | undefined, value: unknown): void;
  /** The text a model may receive. An error means nothing may be sent. */
  outbound(text: string): Promise<Result<string, string>>;
  restore<T>(value: T): T;
}

export function createDataGuard(protector?: Protector): DataGuard {
  const vault = createVault();

  return {
    learn(schema, value) {
      if (!schema) return;
      for (const found of sensitiveValues(schema, value)) vault.add(found.field, found.value);
    },

    async outbound(text) {
      const hidden = vault.hide(text);
      if (!protector) return ok(hidden);
      try {
        const answer = await protector(hidden);
        let safe = answer.text;
        for (const [placeholder, value] of Object.entries(answer.replacements ?? {})) {
          const used = vault.add("data", value, placeholder);
          if (used !== placeholder) safe = safe.replaceAll(placeholder, () => used);
        }
        return ok(safe);
      } catch (error) {
        // the reason only: the text must not travel in an error
        return err(error instanceof Error && error.message.startsWith("The data protector") ? error.message : "The data protector gave no usable answer.");
      }
    },

    restore: (value) => vault.restore(value),
  };
}
