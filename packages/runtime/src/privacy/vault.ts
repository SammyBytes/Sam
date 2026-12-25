/** Below this length a value is only replaced where it stands alone, so ordinary words survive. */
const SHORT = 3;

/** The values one run keeps away from models, and the placeholders that stand for them. */
export interface Vault {
  /** Registers a value under a placeholder, and returns the placeholder in use. */
  add(field: string, value: string, preferred?: string): string;
  hide(text: string): string;
  /** Puts the real values back in every string of `value`. */
  restore<T>(value: T): T;
}

export function createVault(): Vault {
  const placeholders = new Map<string, string>();
  const values = new Map<string, string>();

  return {
    add(field, value, preferred) {
      const known = placeholders.get(value);
      if (known) return known;

      let placeholder = preferred && !values.has(preferred) ? preferred : "";
      for (let index = 1; !placeholder || values.has(placeholder); index++) placeholder = `<${field}_${index}>`;
      placeholders.set(value, placeholder);
      values.set(placeholder, value);
      return placeholder;
    },

    hide(text) {
      // longest first, so a value that contains another is replaced whole
      const ordered = [...placeholders].sort(([left], [right]) => right.length - left.length);
      return ordered.reduce((result, [value, placeholder]) => replaceValue(result, value, placeholder), text);
    },

    restore<T>(value: T): T {
      return mapStrings(value, (text) => [...values].reduce((result, [placeholder, real]) => result.replaceAll(placeholder, () => real), text)) as T;
    },
  };
}

function replaceValue(text: string, value: string, placeholder: string): string {
  // a value inside JSON.stringify output is escaped
  const forms = new Set([value, JSON.stringify(value).slice(1, -1)]);
  let result = text;
  for (const form of forms) {
    result =
      form.length >= SHORT
        ? result.replaceAll(form, () => placeholder)
        : result.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(form)}(?![\\p{L}\\p{N}])`, "gu"), () => placeholder);
  }
  return result;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mapStrings(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === "string") return change(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, change));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, change)]));
}
