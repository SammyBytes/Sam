// What the growing tree remembers: every published version, oldest first, in the order it came out.
// Words: hist-<id> in src/i18n/*.ftl. Add a line here after each release.
export type Release = { id: string; name: string; date: string; kind: "release" | "pre" | "studio" };

const r = (name: string, date: string, kind: Release["kind"] = "release"): Release => ({
  id: name.replace(/[^a-z0-9]+/gi, "-").toLowerCase(),
  name,
  date,
  kind,
});

export const history: Release[] = [
  r("v0.1.0", "2026-11-08"),
  r("v0.2.0", "2026-11-09"),
  r("v0.3.0", "2026-11-13"),
  r("v0.4.0", "2026-11-13"),
  r("v0.5.0-rc.1", "2026-11-14", "pre"),
  r("v0.5.0-rc.2", "2026-11-15", "pre"),
  r("v0.5.0", "2026-11-15"),
  r("v0.6.0", "2026-11-24"),
  r("v0.7.0", "2026-11-28"),
  r("v0.8.0", "2026-12-12"),
  r("v0.9.0", "2026-12-14"),
  r("v0.10.0", "2026-12-15"),
  r("v0.11.0", "2026-12-16"),
  r("v0.12.0", "2026-12-18"),
  r("v0.13.0", "2026-12-20"),
  r("studio α1", "2026-12-23", "studio"),
  r("studio α2", "2026-12-23", "studio"),
  r("studio α3", "2026-12-24", "studio"),
  r("v0.14.0", "2026-12-24"),
];
