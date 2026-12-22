// The projects opened on this machine. A project is a folder; we remember the flow file last opened in it.

export type Recent = { file: string; at: number; pinned: boolean };

export const RECENT_SHOWN = 8;
const KEPT = 30;

const cut = (file: string) => Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\"));
/** The folder of a flow file: what makes two entries the same project. */
export const folderOf = (file: string): string => file.slice(0, Math.max(0, cut(file)));
export const projectName = (file: string): string => {
  const folder = folderOf(file);
  return folder.slice(cut(folder) + 1) || file.slice(cut(file) + 1);
};

/** Two letters that tell projects apart when only the tile shows: `invoice-reader` is IR, `changelog` is CH. */
export function initials(name: string): string {
  const [first = "", second] = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return (second ? first[0]! + second[0]! : first.slice(0, 2)).toUpperCase();
}

/** The same color for the same project, every time: one of `count` choices. */
export const hueOf = (name: string, count: number): number => [...name].reduce((sum, c) => (sum * 31 + c.codePointAt(0)!) % 9973, 0) % count;

/** Puts the file first, as opened at `now`. A pinned project stays pinned; the oldest unpinned ones are dropped. */
export function touch(list: readonly Recent[], file: string, now: number): Recent[] {
  const folder = folderOf(file);
  const before = list.find((r) => folderOf(r.file) === folder);
  const rest = list.filter((r) => r !== before);
  let loose = 1;
  return [{ file, at: now, pinned: before?.pinned ?? false }, ...rest.filter((r) => r.pinned || loose++ < KEPT)];
}

export const togglePin = (list: readonly Recent[], file: string): Recent[] => list.map((r) => (r.file === file ? { ...r, pinned: !r.pinned } : r));
export const forget = (list: readonly Recent[], file: string): Recent[] => list.filter((r) => r.file !== file);

export function sections(list: readonly Recent[]): { pinned: Recent[]; recent: Recent[] } {
  const latest = [...list].sort((a, b) => b.at - a.at);
  return { pinned: latest.filter((r) => r.pinned), recent: latest.filter((r) => !r.pinned).slice(0, RECENT_SHOWN) };
}

export type Ago = { unit: "now" | "minutes" | "hours" | "days" | "months"; count: number };
export function ago(at: number, now: number): Ago {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 2) return { unit: "now", count: 0 };
  if (minutes < 60) return { unit: "minutes", count: minutes };
  if (minutes < 1440) return { unit: "hours", count: Math.floor(minutes / 60) };
  if (minutes < 43_200) return { unit: "days", count: Math.floor(minutes / 1440) };
  return { unit: "months", count: Math.floor(minutes / 43_200) };
}

/** What was saved, without whatever is not a recent project. */
export function parseRecents(text: string | null): Recent[] {
  try {
    const value: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(value) ? value.filter((r): r is Recent => typeof r?.file === "string" && typeof r.at === "number" && typeof r.pinned === "boolean") : [];
  } catch {
    return [];
  }
}
