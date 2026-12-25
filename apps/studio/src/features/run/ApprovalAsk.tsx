// The running flow stops here until the person says yes or no. Closing it is a no.

import { Show } from "solid-js";
import { asked, type Question } from "../../state/approval";
import { Layer } from "../../ui/layers";
import { Markdown } from "../../ui/Markdown";
import { language, tr } from "../../i18n";

export function ApprovalAsk() {
  return <Show when={asked()} keyed>{(q) => <Ask question={q} />}</Show>;
}

function Ask(props: { question: Question }) {
  const say = (approved: boolean) => props.question.answer(approved);
  const deadline = () => new Date(props.question.until).toLocaleString(language(), { dateStyle: "medium", timeStyle: "short" });
  return (
    <div class="scrim">
      <Layer close={() => say(false)} modal />
      <div class="sheet ask" role="alertdialog" aria-label={tr("approve-title")}>
        <h2>{props.question.message}</h2>
        <Markdown class="ask__data" text={props.question.data} />
        <p class="ask__cost">{tr("approve-until", { when: deadline() })}</p>
        <footer>
          <button type="button" class="top__button" ref={(el) => queueMicrotask(() => el.focus())} onClick={() => say(false)}>{tr("approve-no")}</button>
          <button type="button" class="top__run" onClick={() => say(true)}>{tr("approve-yes")}</button>
        </footer>
      </div>
    </div>
  );
}
