// The project's folder, as the editor sees it. The window around the editor's frame does the reading and
// writing: a frame has no way of its own to the computer.
export type Disk = {
  load: (folder: string) => Promise<string | null>;
  /** `keepOld` sets the drawing that is there aside first: it could not be read. */
  save: (folder: string, flow: string, sb: string | null, keepOld: boolean) => void;
};

declare global {
  interface Window { studioDisk?: Disk }
}

export const disk = (): Disk | undefined => (window.parent === window ? undefined : window.parent.studioDisk);
