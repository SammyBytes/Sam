/** Below this length a value is only replaced where it stands alone, so ordinary words survive. */
const SHORT = 3;

/** Levels of JSON escaping a value is still recognised through. */
const ESCAPES = 4;

/** The values one run keeps away from models, and the placeholders that stand for them. */
export interface Vault {
  /** Registers a value under a placeholder, and returns the placeholder in use. */
  add(field: string, value: string, preferred?: string): string;
  /** `shown` are values this text may carry as they are. */
  hide(text: string, shown?: ReadonlySet<string>): string;
  /** Where the registered values sit in `text`, as `[start, end)`. */
  spans(text: string): [number, number][];
  /** Puts the real values back in every string of `value`. */
  restore<T>(value: T): T;
}

export function createVault(): Vault {
  const placeholders = new Map<string, string>();
  const values = new Map<string, string>();

  const add = (field: string, value: string, preferred?: string): string => {
    const known = placeholders.get(value);
    if (known) return known;

    let placeholder = preferred && !values.has(preferred) ? preferred : "";
    for (let index = 1; !placeholder || values.has(placeholder); index++) placeholder = `<${field}_${index}>`;
    placeholders.set(value, placeholder);
    values.set(placeholder, value);
    return placeholder;
  };

  return {
    add,

    hide(text, shown) {
      const found = matcher([...placeholders.keys()].filter((value) => !shown?.has(value)));
      if (!found) return text;
      // placeholders already in the text are kept as they are, and nothing is looked for inside them
      const kept = values.size > 0 ? [...text.matchAll(new RegExp([...values.keys()].map(escape).join("|"), "gu"))] : [];
      const inPlaceholder = (at: number): boolean => kept.some((match) => at >= match.index && at < match.index + match[0].length);
      let result = "";
      let done = 0;
      for (const [start, end, first] of occurrences(text, found.pattern)) {
        if (inPlaceholder(start)) continue;
        const match = text.slice(start, end);
        // values that overlap are replaced as one, so no part of either is left
        const placeholder = placeholders.get(found.values.get(match) ?? match) ?? add(placeholders.get(found.values.get(first)!)!.slice(1).replace(/_\d+>$|>$/u, ""), match);
        result += text.slice(done, start) + placeholder;
        done = end;
      }
      return result + text.slice(done);
    },

    spans(text) {
      const found = matcher([...placeholders.keys()]);
      return found ? occurrences(text, found.pattern).map(([start, end]) => [start, end]) : [];
    },

    restore<T>(value: T): T {
      return mapStrings(value, (text) => [...values].reduce((result, [placeholder, real]) => result.replaceAll(placeholder, () => real), text)) as T;
    },
  };
}

/** Where values sit, those that overlap joined, each with the first one found there. */
function occurrences(text: string, pattern: RegExp): [number, number, string][] {
  const found: [number, number, string][] = [];
  // looked ahead for, so one value does not hide another that starts inside it
  for (const match of text.matchAll(new RegExp(`(?=(${pattern.source}))`, "gu"))) {
    const end = match.index + match[1]!.length;
    const last = found.at(-1);
    if (last && match.index < last[1]) last[1] = Math.max(last[1], end);
    else found.push([match.index, end, match[1]!]);
  }
  return found;
}

/** One pattern for every value, longest first so a value that contains another is replaced whole. */
function matcher(secrets: string[]): { pattern: RegExp; values: Map<string, string> } | undefined {
  const values = new Map<string, string>();
  for (const value of secrets) {
    // a value inside JSON.stringify output is escaped, once for each time it went through
    let form = value;
    for (let depth = 0; depth < ESCAPES; depth++) {
      values.set(form, value);
      form = JSON.stringify(form).slice(1, -1);
    }
  }
  if (values.size === 0) return undefined;

  const alternatives = [...values.keys()]
    .sort((left, right) => right.length - left.length)
    .map((form) => (form.length >= SHORT ? escape(form) : `(?<![\\p{L}\\p{N}<_])${escape(form)}(?![\\p{L}\\p{N}>_])`));
  return { pattern: new RegExp(alternatives.join("|"), "gu"), values };
}

export function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mapStrings(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === "string") return change(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, change));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, change)]));
}
