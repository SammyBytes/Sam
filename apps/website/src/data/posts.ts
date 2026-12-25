// Release notes: one Markdown file per post and language in src/posts/, newest first.
import { Marked } from "marked";
import type { Lang } from "../i18n";

export type Post = { slug: string; date: string; version: string; title: string; summary: string; body: string };

/** `---` fenced `key: value` lines, then the text. */
export function parse(slug: string, source: string): Post {
  const found = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source);
  if (!found) throw new Error(`post ${slug}: no header`);
  const head = Object.fromEntries(found[1]!.split("\n").map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1).trim()]));
  for (const key of ["date", "version", "title", "summary"]) if (!head[key]) throw new Error(`post ${slug}: no ${key}`);
  return { slug, date: head.date!, version: head.version!, title: head.title!, summary: head.summary!, body: found[2]! };
}

const files = import.meta.glob<string>("../posts/*/*.md", { query: "?raw", import: "default", eager: true });

export const posts = (lang: Lang): Post[] =>
  Object.entries(files)
    .filter(([path]) => path.startsWith(`../posts/${lang}/`))
    .map(([path, source]) => parse(path.slice(path.lastIndexOf("/") + 1, -3), source))
    .sort((a, b) => b.date.localeCompare(a.date));

export const render = (post: Post): string => new Marked().parse(post.body, { async: false }) as string;

export const day = (date: string, lang: Lang): string => new Date(`${date}T00:00:00Z`).toLocaleDateString(lang, { dateStyle: "long", timeZone: "UTC" });
