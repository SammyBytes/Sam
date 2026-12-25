// The roadmap standard (docs/roadmap-standard.md) as code: what a release needs from the website, and
// how a drafted update is written into it. Everything here is pure except `read` and `write`.
import { compare, numbers } from "../../apps/website/src/data/versions";

export type Release = { name: string; date: string; kind: "release" | "pre" | "studio" };
export type Feature = { id: string; state: string; at: (string | null)[]; pr?: number };
export type Plan = { revisions: { id: string; date: string }[]; features: Feature[] };
export type Site = { history: Release[]; plan: Plan; words: { en: string; es: string }; posts: { en: string[]; es: string[] } };

const languages = ["en", "es"] as const;
const isVersion = (b: string | null | undefined): b is string => !!b && /^\d/.test(b);
const key = (name: string) => name.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
const has = (words: string, id: string) => new RegExp(`^${id} = .+`, "m").test(words);

/** Everything that stops version `version` from being released. Empty means the website is up to date. */
export function problems(site: Site, version: string): string[] {
  const found: string[] = [];
  const name = `v${version}`;
  if (!site.history.some((h) => h.name === name)) found.push(`history.json has no ${name}`);
  for (const h of site.history)
    for (const lang of languages) if (!has(site.words[lang], `hist-${key(h.name)}`)) found.push(`${lang}.ftl has no hist-${key(h.name)}`);
  for (const f of site.plan.features) {
    if (f.at.length !== site.plan.revisions.length) found.push(`${f.id}: one place per revision is needed`);
    for (const lang of languages)
      for (const part of ["title", "text"]) if (!has(site.words[lang], `road-${f.id}-${part}`)) found.push(`${lang}.ftl has no road-${f.id}-${part}`);
  }
  // a pre-release only has to be on the tree
  if (version.includes("-")) return found;
  for (const lang of languages)
    if (!site.posts[lang].some((post) => new RegExp(`^version: ${version.replaceAll(".", "\\.")}$`, "m").test(post))) found.push(`no ${lang} release post for ${version}`);
  for (const f of site.plan.features) {
    const at = f.at.at(-1);
    if (isVersion(at) && compare(at, version) <= 0 && f.state !== "shipped")
      found.push(`${f.id} is planned for ${at} and not shipped: mark it shipped or move it`);
  }
  return found;
}

export type Added = { id: string; title_en: string; title_es: string; text_en: string; text_es: string };
export type Update = {
  history_en: string; history_es: string;
  title_en: string; title_es: string; summary_en: string; summary_es: string; body_en: string; body_es: string;
  shipped: string[]; added: Added[];
};

/** A draft comes from a model: nothing of it reaches a file before passing here. */
export function rejected(update: Update, plan: Plan): string[] {
  const found: string[] = [];
  const line = (name: string, value: unknown) => {
    if (typeof value !== "string" || !value.trim() || /[\n\r{}<>]/.test(value)) found.push(`${name} must be one line of plain text`);
  };
  for (const lang of languages) {
    line(`history_${lang}`, update[`history_${lang}`]);
    line(`title_${lang}`, update[`title_${lang}`]);
    line(`summary_${lang}`, update[`summary_${lang}`]);
    const body = update[`body_${lang}`];
    // HTML would be published as it is; code is the only place for angle brackets
    if (typeof body !== "string" || !body.trim() || /<[a-z!/]|javascript:/i.test(body.replace(/`[^`]*`/g, "")))
      found.push(`body_${lang} must be Markdown without HTML`);
  }
  const known = new Map(plan.features.map((f) => [f.id, f]));
  for (const id of update.shipped) if (!known.has(id) || known.get(id)!.state === "shipped") found.push(`shipped: "${id}" is not an open feature`);
  for (const a of update.added) {
    if (!/^[a-z][a-z0-9-]{1,30}$/.test(a.id) || known.has(a.id)) found.push(`added: "${a.id}" is not a new id`);
    for (const part of ["title_en", "title_es", "text_en", "text_es"] as const) line(`added ${a.id} ${part}`, a[part]);
  }
  return found;
}

export const nextMinor = (version: string): string => `${numbers(version)[0]}.${numbers(version)[1]! + 1}.0`;

/**
 * The plan once `version` is out. What shipped stays in it, what was due and did not ship moves on,
 * and the past is kept as a new revision.
 */
export function release(plan: Plan, version: string, date: string, shipped: string[], added: string[]): Plan {
  const id = `v${version}`;
  if (plan.revisions.some((r) => r.id === id)) return plan;
  let changed = added.length > 0;
  const features: Feature[] = plan.features.map((f) => {
    const before = f.at.at(-1) ?? null;
    let now = before, state = f.state;
    if (shipped.includes(f.id)) [now, state] = [version, "shipped"];
    else if (state !== "shipped" && isVersion(before) && compare(before, version) <= 0) now = nextMinor(version);
    if (now !== before) changed = true;
    return { ...f, state, at: [...f.at, now] };
  });
  // nothing moved: the states change, the history of the plan does not
  if (!changed) return { revisions: plan.revisions, features: features.map((f) => ({ ...f, at: f.at.slice(0, -1) })) };
  const revisions = [...plan.revisions, { id, date }];
  for (const name of added) features.push({ id: name, state: "shipped", at: [...plan.revisions.map(() => null), version] });
  return { revisions, features };
}

export const formatPlan = (plan: Plan): string =>
  `{\n  "revisions": [\n${plan.revisions.map((r) => "    " + JSON.stringify(r)).join(",\n")}\n  ],\n  "features": [\n${plan.features.map((f) => "    " + JSON.stringify(f)).join(",\n")}\n  ]\n}\n`;
export const formatHistory = (history: Release[]): string => `[\n${history.map((h) => "  " + JSON.stringify(h)).join(",\n")}\n]\n`;

export const root = `${import.meta.dir}/../..`;
const source = `${root}/apps/website/src`;

export async function read(): Promise<Site> {
  const text = (path: string) => Bun.file(`${source}/${path}`).text();
  const posts = async (lang: string) => Promise.all([...new Bun.Glob("*.md").scanSync(`${source}/posts/${lang}`)].map((f) => text(`posts/${lang}/${f}`)));
  return {
    history: JSON.parse(await text("data/history.json")),
    plan: JSON.parse(await text("data/roadmap.json")),
    words: { en: await text("i18n/en.ftl"), es: await text("i18n/es.ftl") },
    posts: { en: await posts("en"), es: await posts("es") },
  };
}

/** Writes a drafted update for `version` into the website. */
export async function write(site: Site, version: string, date: string, update: Update): Promise<void> {
  const name = `v${version}`;
  if (!site.history.some((h) => h.name === name))
    await Bun.write(`${source}/data/history.json`, formatHistory([...site.history, { name, date, kind: version.includes("-") ? "pre" : "release" }]));
  await Bun.write(`${source}/data/roadmap.json`, formatPlan(release(site.plan, version, date, update.shipped, update.added.map((a) => a.id))));
  for (const lang of languages) {
    const lines = [
      has(site.words[lang], `hist-${key(name)}`) ? "" : `hist-${key(name)} = ${update[`history_${lang}`]}`,
      ...update.added.flatMap((a) => [`road-${a.id}-title = ${a[`title_${lang}`]}`, `road-${a.id}-text = ${a[`text_${lang}`]}`]),
    ].filter(Boolean);
    await Bun.write(`${source}/i18n/${lang}.ftl`, site.words[lang] + lines.map((l) => `${l}\n`).join(""));
    await Bun.write(
      `${source}/posts/${lang}/${key(name)}.md`,
      `---\ndate: ${date}\nversion: ${version}\ntitle: ${update[`title_${lang}`]}\nsummary: ${update[`summary_${lang}`]}\n---\n${update[`body_${lang}`].trim()}\n`,
    );
  }
}
