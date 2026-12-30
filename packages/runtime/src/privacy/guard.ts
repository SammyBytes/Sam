import type { z } from "zod";
import { err, ok, type Result } from "../result";
import type { Protector } from "./protector";
import { isSensitive, sensitiveValues } from "./sensitive";
import { createVault, escape } from "./vault";

/** Everything between a run's data and its models. */
export interface DataGuard {
  /** Remembers the marked values of data that entered the run from another system. */
  learn(schema: z.ZodTypeAny | undefined, value: unknown): void;
  /** Those of a model's answer. One already known keeps its origin: the model only repeated it. */
  echo(schema: z.ZodTypeAny | undefined, value: unknown): void;
  /** Those of a record of a `store`, which a step may be granted to read. */
  learnStored(store: string, schema: z.ZodTypeAny, record: unknown): void;
  /** The text a model may receive. An error means nothing may be sent. `granted` are `Store.field` names. */
  outbound(text: string, granted?: readonly string[]): Promise<Result<string, string>>;
  restore<T>(value: T): T;
  /** Where known private values sit in `text`. */
  spans(text: string): [number, number][];
}

export function createDataGuard(protector?: Protector): DataGuard {
  const vault = createVault();
  /** Where each value was seen: the store fields it sits in, or `null` when it also came from elsewhere. */
  const origins = new Map<string, Set<string> | null>();

  const remember = (schema: z.ZodTypeAny, value: unknown, origin: string | null | undefined, field?: string): void => {
    for (const found of sensitiveValues(schema, value, field)) {
      vault.add(found.field, found.value);
      const known = origins.get(found.value);
      // `undefined`: a repetition, which says nothing about where the value is from
      if (origin === undefined) {
        if (known === undefined) origins.set(found.value, null);
      } else if (origin === null || known === null) origins.set(found.value, null);
      else origins.set(found.value, (known ?? new Set()).add(origin));
    }
  };

  /** Values every origin of which this step was granted. */
  const shownTo = (granted: readonly string[]): Set<string> =>
    new Set([...origins].filter(([, from]) => from !== null && [...from].every((name) => granted.includes(name))).map(([value]) => value));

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
      if (schema) remember(schema, value, null);
    },

    echo(schema, value) {
      if (schema) remember(schema, value, undefined);
    },

    learnStored(store, schema, record) {
      const { shape } = schema as { shape?: Record<string, z.ZodTypeAny> };
      if (!shape || record === null || typeof record !== "object") return;
      for (const [name, child] of Object.entries(shape)) {
        const value = (record as Record<string, unknown>)[name];
        // only a field marked itself can be granted
        if (isSensitive(child)) remember(child, value, `${store}.${name}`, name);
        else remember(child, value, null, name);
      }
    },

    async outbound(text, granted = []) {
      const hidden = vault.hide(text, granted.length > 0 ? shownTo(granted) : undefined);
      if (!protector) return ok(hidden);
      try {
        return adopt(await protector(hidden), hidden);
      } catch (error) {
        // the reason only: the text must not travel in an error
        return err(error instanceof Error && error.message.startsWith("The data protector") ? error.message : "The data protector gave no usable answer.");
      }
    },

    restore: (value) => vault.restore(value),
    spans: (text) => vault.spans(text),
  };
}
