// The picture of a change, in the person's language; some have none. They are shots of the app itself.
import { language } from "./i18n";
import apiEn from "./news/api-en.webp";
import apiEs from "./news/api-es.webp";
import attachEn from "./news/attach-en.webp";
import attachEs from "./news/attach-es.webp";
import keepEn from "./news/keep-en.webp";
import keepEs from "./news/keep-es.webp";

const PICTURES: Record<string, Record<"en" | "es", string>> = { keep: { en: keepEn, es: keepEs }, attach: { en: attachEn, es: attachEs }, api: { en: apiEn, es: apiEs } };

export const picture = (id: string): string | undefined => PICTURES[id]?.[language()];
