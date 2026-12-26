// The project's folder, as the editor sees it. The window around the editor's frame does the reading and
// writing: a frame has no way of its own to the computer.
export type Disk = {
  load: (folder: string, name: string) => Promise<string | null>;
  /** `keepOld` sets the drawing that is there aside first: it could not be read. */
  save: (folder: string, name: string, flow: string, sb: string | null, keepOld: boolean) => void;
  keepRun: (folder: string, name: string, at: number, record: string) => void;
  runs: (folder: string, name: string) => Promise<string[]>;
  /** A `.sb` of the person's own, opened as it is. */
  source: {
    read: (path: string) => Promise<string>;
    /** `false` when the file no longer says `expected`: nothing is written. */
    write: (path: string, expected: string, text: string) => Promise<boolean>;
    positions: (path: string) => Promise<string | null>;
    keepPositions: (path: string, drawing: string) => Promise<void>;
  };
};

/** The flow's file name inside the project; empty for its first one. */
export const flowName = new URLSearchParams(typeof location === "undefined" ? "" : location.search).get("flow") ?? "";

declare global {
  interface Window { studioDisk?: Disk }
}

export const disk = (): Disk | undefined => (window.parent === window ? undefined : window.parent?.studioDisk);
