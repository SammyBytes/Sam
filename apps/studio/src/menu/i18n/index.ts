// The menu's words, in Mozilla's Fluent format: one file per language.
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
export const bundles: Record<Language, FluentBundle> = { en: load("en", en), es: load("es", es) };

const KEY = "sam-proto-language";
const stored = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
const [language, setSignal] = createSignal<Language>(stored === "es" ? "es" : "en");
export { language };

export function setLanguage(next: Language): void {
  if (typeof localStorage !== "undefined") localStorage.setItem(KEY, next);
  if (typeof document !== "undefined") document.documentElement.lang = next;
  setSignal(next);
}

// the editor is a frame of its own: it hears the choice made in the menu around it
if (typeof window !== "undefined") window.addEventListener("storage", (e) => { if (e.key === KEY) setSignal(e.newValue === "es" ? "es" : "en"); });

/** The text of a message in the chosen language; what reads it in the page changes when the language does. */
export function t(id: string, args?: Record<string, FluentVariable>): string {
  const bundle = bundles[language()];
  const pattern = bundle.getMessage(id)?.value;
  return pattern ? bundle.formatPattern(pattern, args, []) : id;
}
