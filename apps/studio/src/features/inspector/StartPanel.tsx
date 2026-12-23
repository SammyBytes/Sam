// The entry: the text rehearsals start from.

import { run, setInput } from "../../state/rehearsal";
import { tr } from "../../i18n";

export function StartPanel() {
  return (
    <>
      <section>
        <h3>{tr("start-what")}</h3>
        <textarea rows="3" aria-label={tr("test-text")} value={run().input} onInput={(e) => setInput(e.currentTarget.value)} />
        <p class="help">{tr("test-text-note")}</p>
      </section>
    </>
  );
}
