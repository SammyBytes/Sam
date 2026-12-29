// The reports made from what is on screen, under the flow's name.
import type { Answer, Report } from "../core/report";
import { language, tr } from "../i18n";
import { flow } from "./store";

const moment = (at: number) => new Date(at).toLocaleString(language(), { dateStyle: "medium", timeStyle: "short" });

export const stepReport = (name: string, answer: Answer[]): Report => ({ title: `${flow().name} - ${name}`, parts: [{ name, answer }] });

export const resultReport = (result: string): Report => ({ title: flow().name, parts: [], result: { label: tr("flow-gives"), text: result } });

/** Everything about one run: what was asked, what each step answered and what came out. */
export const runReport = (of: { at?: number; input: string; entries: { name: string; answer: Answer[] }[]; result: string; error?: string }): Report => ({
  title: flow().name,
  when: moment(of.at ?? Date.now()),
  input: { label: tr("report-input"), text: of.input },
  parts: of.entries.filter((e) => e.answer.length).map((e) => ({ name: e.name, answer: e.answer })),
  ...(of.result ? { result: { label: tr("flow-gives"), text: of.result } } : {}),
  error: of.error,
});
