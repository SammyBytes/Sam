// The site's words, in Mozilla's Fluent format: one file per language, the same keys in both.
import { FluentBundle, FluentResource, type FluentVariable } from "@fluent/bundle";
import en from "./en.ftl?raw";
import es from "./es.ftl?raw";

export type Lang = "en" | "es";

const load = (lang: Lang, source: string): FluentBundle => {
  const bundle = new FluentBundle(lang, { useIsolating: false });
  const errors = bundle.addResource(new FluentResource(source));
  if (errors.length) throw new Error(`website ${lang}.ftl: ${errors[0]!.message}`);
  return bundle;
};
const bundles: Record<Lang, FluentBundle> = { en: load("en", en), es: load("es", es) };

/** A missing message stops the build rather than reaching a visitor. */
export const translator = (lang: Lang) => (id: string, args?: Record<string, FluentVariable>): string => {
  const pattern = bundles[lang].getMessage(id)?.value;
  if (!pattern) throw new Error(`website ${lang}.ftl: no message "${id}"`);
  return bundles[lang].formatPattern(pattern, args, []);
};

/** A link inside the site, in the given language. `path` is "" for the home page. */
export const href = (lang: Lang, path = ""): string => `${import.meta.env.BASE_URL.replace(/\/$/, "")}/${lang === "es" ? "es/" : ""}${path}`;
