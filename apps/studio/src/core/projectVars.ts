// The variables of a project, the folder its `.sb` is in: their names here, their values only in the system keychain.

export type Var = { name: string; secret: boolean };

/** Names that change how programs run or where they sign in; `keys.rs` refuses the same ones. */
const RESERVED = /^(PATH|PATHEXT|HOME|SHELL|USER|LOGNAME|LANG|TERM|TMP|TEMP|TMPDIR|PWD|IFS|ENV|BASH_ENV|ZDOTDIR|PERL5LIB|PERL5OPT|RUBYOPT|RUBYLIB|SYSTEMROOT|WINDIR|COMSPEC|APPDATA|LOCALAPPDATA|USERPROFILE|PSMODULEPATH|HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY|GH_TOKEN|GITHUB_TOKEN|CDPATH|GLOBIGNORE)$|^(LD|DYLD|NODE|BUN|GIT|SSH|SAM|STUDIO|XDG|PYTHON|JAVA|NPM|SSL|CURL|ANTHROPIC|CLAUDE|OPENCODE)_/;

export const usable = (name: string): boolean => /^[A-Z][A-Z0-9_]{0,39}$/.test(name) && !RESERVED.test(name);

/** What was typed, as a variable is written. */
export const asName = (typed: string): string => typed.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/** The folder a file is in: its project. */
export const folderOf = (file: string): string => file.replace(/[\\/][^\\/]*$/, "");

/** Sixteen characters that stand for a folder in the keychain: two FNV-1a hashes of its path. */
function mark(folder: string): string {
  const hash = (seed: number) => {
    let h = seed;
    for (const byte of new TextEncoder().encode(folder)) h = Math.imul(h ^ byte, 16777619) >>> 0;
    return h.toString(16).padStart(8, "0");
  };
  return (hash(2166136261) + hash(84696351)).toUpperCase();
}

export const keychainName = (folder: string, name: string): string => `SB_${mark(folder)}_${name}`;

type Store = Pick<Storage, "getItem" | "setItem">;
const read = <T>(store: Store, key: string, empty: T): T => {
  try {
    return JSON.parse(store.getItem(key) ?? "null") ?? empty;
  } catch {
    return empty;
  }
};

export const variables = (folder: string, store: Store = localStorage): Var[] => read<Var[]>(store, `studio.vars:${folder}`, []).filter((v) => usable(v?.name));

export function declare(folder: string, added: Var, store: Store = localStorage): void {
  store.setItem(`studio.vars:${folder}`, JSON.stringify([...variables(folder, store).filter((v) => v.name !== added.name), added]));
}

type Destination = { env: string; to: string };

/** Where keys would go that the person has not yet said yes to. */
export function unapproved(folder: string, going: Destination[], store: Store = localStorage): Destination[] {
  const yes = read<Record<string, string[]>>(store, `studio.sent:${folder}`, {});
  return going.filter((g) => !yes[g.env]?.includes(g.to));
}

export function approve(folder: string, going: Destination[], store: Store = localStorage): void {
  const yes = read<Record<string, string[]>>(store, `studio.sent:${folder}`, {});
  for (const g of going) yes[g.env] = [...new Set([...(yes[g.env] ?? []), g.to])];
  store.setItem(`studio.sent:${folder}`, JSON.stringify(yes));
}
