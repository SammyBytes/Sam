// The system keychain, as the editor sees it through the window around its frame. It saves and asks; it never reads.
export type Keys = {
  saved: (names: string[]) => Promise<string[]>;
  save: (name: string, value: string) => Promise<void>;
};

declare global {
  interface Window { studioKeys?: Keys }
}

export const keychain = (): Keys | undefined => (window.parent === window ? undefined : window.parent.studioKeys);
