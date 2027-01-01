// The system keychain, as the editor sees it through the window around its frame. It saves and asks; it never reads.
export type Keys = {
  saved: (names: string[]) => Promise<string[]>;
  save: (name: string, value: string) => Promise<void>;
  /** What a service lists, asked for natively: the address and key are named, never read here. */
  models: (url: string | null, urlFrom: string | null, key: string | null) => Promise<string[]>;
  /** The person's profiles for a provider (by its id), and the usual one. */
  profiles: (provider: string) => { names: string[]; usual?: string };
};

declare global {
  interface Window { studioKeys?: Keys }
}

export const keychain = (): Keys | undefined => (window.parent === window ? undefined : window.parent?.studioKeys);
