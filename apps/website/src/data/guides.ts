// The guides of the site. Apart from "start", they are the repository's own documents, so they cannot drift.
import { createHash } from "node:crypto";
import { Marked } from "marked";
import type { Lang } from "../i18n";

const repository = "https://github.com/SammyBytes/Sam/blob/main/";

/** slug → file, from the top of the repository. */
export const documents: Record<string, string> = {
  language: "README.md",
  architecture: "docs/architecture.md",
  compatibility: "docs/COMPATIBILITY.md",
  models: "docs/model-compatibility.md",
  ci: "docs/ci-deployment.md",
  diagnostics: "docs/diagnostic.md",
  capabilities: "docs/agent-capabilities.md",
  github: "docs/github-app.md",
  usage: "docs/usage-accounting.md",
  security: "docs/SECURITY_AND_DATA.md",
};
export const slugs = ["start", ...Object.keys(documents)];

const sources = import.meta.glob<string>(["../../../../README.md", "../../../../docs/*.md"], { query: "?raw", import: "default", eager: true });
const started = import.meta.glob<string>("../guides/start.*.md", { query: "?raw", import: "default", eager: true });
const translated = import.meta.glob<string>("../guides/es/*.md", { query: "?raw", import: "default", eager: true });

/** A link as written in a document, pointed at the guide it names, or at the file in the repository. */
export function rewrite(link: string, from: string, guides: string): string {
  if (/^([a-z]+:|#|\/)/i.test(link)) return link;
  const target = new URL(link, `http://repo/${from}`);
  const file = target.pathname.slice(1);
  const slug = Object.keys(documents).find((s) => documents[s] === file);
  if (slug) return `${guides}${slug}/${target.hash}`;
  // the documents' own index is this site's list of guides
  if (file === "docs/README.md" || file === "docs/") return guides;
  return repository + file + target.hash;
}

export type Heading = { id: string; text: string };

/** The document as a page: headings that can be linked to, and links that stay on the site. */
export function render(slug: string, lang: Lang, guides: string): { html: string; headings: Heading[]; outdated: boolean } {
  const own = slug === "start";
  const original = own ? undefined : sources[`../../../../${documents[slug]}`];
  const translation = lang === "es" && !own ? translated[`../guides/es/${slug}.md`] : undefined;
  const source = own ? started[`../guides/start.${lang}.md`] : (translation ?? original);
  if (!source) throw new Error(`no document for the guide "${slug}"`);

  const headings: Heading[] = [];
  const used = new Map<string, number>();
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        // plain text, for the anchor and the list of sections
        const text = this.parser.parseInline(tokens, this.parser.textRenderer);
        // the same anchors GitHub gives, so links written in the documents keep working
        const base = text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
        const n = used.get(base) ?? 0;
        used.set(base, n + 1);
        const id = n ? `${base}-${n}` : base;
        if (depth === 2) headings.push({ id, text });
        return `<h${depth} id="${id}">${inner}</h${depth}>`;
      },
    },
    walkTokens(token) {
      // the start guide is written for the site: its links are already right
      if (token.type === "link" && !own) token.href = rewrite(token.href, documents[slug]!, guides);
    },
  });
  // status badges are remote images that mean nothing here
  const clean = source.replace(/^\[!\[[^\n]*\n/gm, "");
  const html = (marked.parse(clean, { async: false }) as string).replace(/<table>/g, '<div class="table"><table>').replace(/<\/table>/g, "</table></div>");
  // each translation records which text it was made from, so a page can say when the document has moved on
  const stamp = translation?.match(/^<!-- source: (\w+) -->/)?.[1];
  const outdated = !!translation && stamp !== createHash("sha256").update(original!).digest("hex").slice(0, 16);
  return { html, headings, outdated };
}
