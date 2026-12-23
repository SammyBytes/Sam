import { FluentBundle, FluentResource, type FluentVariable } from "@fluent/bundle";
import { createSignal } from "solid-js";
import en from "./en.ftl" with { type: "text" };
import es from "./es.ftl" with { type: "text" };

export const LANGUAGES = [["en", "English"], ["es", "Español"]] as const;
export type Language = (typeof LANGUAGES)[number][0];

const load = (language: Language, source: string): FluentBundle => {
  const bundle = new FluentBundle(language, { useIsolating: false });
  const errors = bundle.addResource(new FluentResource(source));
  if (errors.length) throw new Error(`${language}.ftl: ${errors[0]!.message}`);
  return bundle;
};
const bundles: Record<Language, FluentBundle> = { en: load("en", en), es: load("es", es) };

const KEY = "sam-studio-language";
const stored = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
const first: Language = stored === "es" ? "es" : "en";
if (typeof document !== "undefined") document.documentElement.lang = first;
const [language, setSignal] = createSignal<Language>(first);
export { language };

export function setLanguage(next: Language): void {
  localStorage.setItem(KEY, next);
  document.documentElement.lang = next;
  setSignal(next);
}

/** The text of a message in the chosen language. A missing one shows its id, so it is noticed. */
export function t(id: string, args?: Record<string, FluentVariable>): string {
  const bundle = bundles[language()];
  const pattern = bundle.getMessage(id)?.value;
  return pattern ? bundle.formatPattern(pattern, args, []) : id;
}
