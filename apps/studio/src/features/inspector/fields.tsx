// The parts of a step's panel that need nothing but their value: the project editor and a hand-written `.sb` show the
// same ones.

import { tr } from "../../i18n";

export function CommandSection(props: { value: string; onInput: (value: string) => void; locked?: boolean }) {
  return (
    <section inert={Boolean(props.locked)}>
      <h3>{tr("command")}</h3>
      <input class="mono" aria-label={tr("command")} value={props.value} onInput={(e) => props.onInput(e.currentTarget.value)} />
      <p class="help">{tr("command-note")}</p>
    </section>
  );
}

export function QuestionSection(props: { value: string; onInput: (value: string) => void; locked?: boolean }) {
  return (
    <section inert={Boolean(props.locked)}>
      <h3>{tr("approve-question")}</h3>
      <textarea rows={2} aria-label={tr("approve-question")} value={props.value} placeholder={tr("approve-question-eg")} onInput={(e) => props.onInput(e.currentTarget.value)} />
      <p class="help">{tr("approve-note")}</p>
    </section>
  );
}
