// The project's folder, as the editor sees it. The window around the editor's frame does the reading and
// writing: a frame has no way of its own to the computer.
export type Disk = {
  load: (folder: string, name: string) => Promise<string | null>;
  /** `keepOld` sets the drawing that is there aside first: it could not be read. */
  save: (folder: string, name: string, flow: string, sb: string | null, keepOld: boolean) => void;
  /** Runs `work` once the writes already asked for in this folder are done; later ones wait for it. */
  after: <T>(folder: string, work: () => Promise<T>) => Promise<T>;
  keepRun: (folder: string, name: string, at: number, record: string) => void;
  runs: (folder: string, name: string) => Promise<string[]>;
  /** Asks the flow's servers: what they offer (`tools`) or locks what was offered (`sync`). Only key names travel. */
  mcp: (folder: string, name: string, action: "tools" | "sync", sb: string, keys: string[]) => Promise<string>;
  pickFolder: () => Promise<string | null>;
};

/** The flow's file name inside the project; empty for its first one. */
export const flowName = new URLSearchParams(typeof location === "undefined" ? "" : location.search).get("flow") ?? "";

declare global {
  interface Window { studioDisk?: Disk }
}

export const disk = (): Disk | undefined => (window.parent === window ? undefined : window.parent?.studioDisk);
