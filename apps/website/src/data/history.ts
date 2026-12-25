// What the growing tree remembers: every published version, oldest first, in the order it came out.
// The list is history.json; words are hist-<id> in src/i18n/*.ftl. See docs/roadmap-standard.md.
import list from "./history.json";

export type Release = { id: string; name: string; date: string; kind: "release" | "pre" | "studio" };

export const historyId = (name: string): string => name.replace(/[^a-z0-9]+/gi, "-").toLowerCase();

export const history: Release[] = (list as Omit<Release, "id">[]).map((h) => ({ ...h, id: historyId(h.name) }));
