import type { Backend } from "./types";

/** Records that live for one run. */
export function memoryBackend(): Backend {
  let records: { data: string; keys: readonly string[] }[] = [];
  return {
    *newestFirst() {
      for (let index = records.length - 1; index >= 0; index--) yield records[index]!.data;
    },
    append(data, keep, keys = []) {
      records.push({ data, keys });
      if (keep !== undefined) records.splice(0, Math.max(0, records.length - keep));
    },
    has: (key) => records.some((record) => record.keys.includes(key)),
    reindex(keys) {
      records = records.map(({ data }) => ({ data, keys: keys(data) }));
    },
    remove(matches) {
      const before = records.length;
      records = records.filter((record) => !matches(record.data));
      return before - records.length;
    },
    // one process, and nothing here waits
    exclusive: (work) => work(),
    close: () => void records.splice(0),
  };
}
