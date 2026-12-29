import type { Backend } from "./types";

/** Records that live for one run. */
export function memoryBackend(): Backend {
  const records: string[] = [];
  return {
    *newestFirst() {
      for (let index = records.length - 1; index >= 0; index--) yield records[index]!;
    },
    append(data, keep) {
      records.push(data);
      if (keep !== undefined) records.splice(0, Math.max(0, records.length - keep));
    },
    remove(matches) {
      const kept = records.filter((data) => !matches(data));
      return records.splice(0, records.length, ...kept).length - kept.length;
    },
    // one process, and nothing here waits
    exclusive: (work) => work(),
    close: () => records.splice(0).length,
  };
}
