// The project's folder, as the editor sees it. The window around the editor's frame does the reading and
// writing: a frame has no way of its own to the computer.
export type FolderInfo = { files: number; unsaved: number };

export type Attached = { folder: string | null; files: string[]; copied: string[] };

export type Saved = { path: string; folder: string };

export type Disk = {
  load: (folder: string, name: string) => Promise<string | null>;
  /** `keepOld` sets the drawing that is there aside first: it could not be read. */
  save: (folder: string, name: string, flow: string, sb: string | null, keepOld: boolean) => void;
  keepRun: (folder: string, name: string, at: number, record: string) => void;
  runs: (folder: string, name: string) => Promise<string[]>;
  pickFolder: () => Promise<string | null>;
  pickFiles: (folder: string) => Promise<string[]>;
  folderInfo: (folder: string) => Promise<FolderInfo>;
  attach: (folder: string, paths: string[]) => Promise<Attached>;
  /** Asks where, and writes there. `null` if the person closed the dialog. */
  saveAs: (name: string, content: string) => Promise<Saved | null>;
  show: (folder: string) => Promise<void>;
};

/** The flow's file name inside the project; empty for its first one. */
export const flowName = new URLSearchParams(typeof location === "undefined" ? "" : location.search).get("flow") ?? "";

declare global {
  interface Window { studioDisk?: Disk }
}

export const disk = (): Disk | undefined => (window.parent === window ? undefined : window.parent?.studioDisk);
