// The entry: the text rehearsals start from.

import { run, setInput } from "../../state/rehearsal";
import { tr } from "../../i18n";
import { WorkFolder } from "./WorkFolder";
import { Composer } from "../run/Composer";

export function StartPanel() {
  return (
    <>
      <WorkFolder />
      <section>
        <h3>{tr("start-what")}</h3>
        <Composer label={tr("test-text")} value={run().input} onInput={setInput} />
        <p class="help">{tr("test-text-note")}</p>
      </section>
    </>
  );
}
