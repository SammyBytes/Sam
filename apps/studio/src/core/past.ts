// A run as it is remembered in the project.
export type Past = {
  at: number;
  input: string;
  result: string;
  error?: string;
  cost: number;
  tokens?: number;
  notes?: string[];
  entries: { name: string; answer: { label: string; value: string }[]; tokens?: number }[];
};

/** `null` for a file that is not one. */
export function readPast(record: string): Past | null {
  try {
    const past = JSON.parse(record) as Past | null;
    return past && typeof past.at === "number" && Array.isArray(past.entries) ? past : null;
  } catch {
    return null;
  }
}
