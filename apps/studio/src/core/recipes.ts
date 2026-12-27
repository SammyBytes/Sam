// Ready-made answers, offered by what the person wants to get. Each one also says what it is good for afterwards.
import { type Field, field } from "./schema";
import { tr } from "../i18n";

export type Recipe = { id: "verdict" | "summary" | "score" | "tasks" | "classify"; fields: () => Field[] };

const told = (key: string) => ({ about: tr(`about-${key}`) });
const why = () => field(tr("name-why"), "string", told("why"));

export const RECIPES: Recipe[] = [
  { id: "verdict", fields: () => [field(tr("field-approved"), "boolean", told("approved")), field(tr("name-problems"), "string", { list: true, ...told("problems") })] },
  { id: "summary", fields: () => [field(tr("name-title"), "string", told("title")), field(tr("name-summary"), "string", told("summary"))] },
  { id: "score", fields: () => [field(tr("name-score"), "number", told("score")), why()] },
  { id: "tasks", fields: () => [field(tr("name-tasks"), "string", { list: true, ...told("tasks") })] },
  { id: "classify", fields: () => [field(tr("name-priority"), "choice", { options: [tr("level-high"), tr("level-mid"), tr("level-low")], ...told("priority") }), why()] },
];
