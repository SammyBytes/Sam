// What the step does: the instructions and what it may touch.

import { For, Show, untrack } from "solid-js";
import { asRole } from "../../../core/compose";
import { freeName } from "../../../core/graph";
import { isDefaultName, providerOf } from "../../../core/providers";
import { roleFor, wantsToChange } from "../../../core/rules";
import { grantsOf } from "../../../core/grants";
import { change, flow, now } from "../../../state/store";
import { Editor } from "../../editor/PromptEditor";
import { useStep } from "../shared";
import { ReceivesSection } from "./ReceivesSection";
import { GrantsSection } from "./GrantsSection";
import { tr } from "../../../i18n";

export function TaskSection(props: { id: string; rename: (name: string) => void; onClick: () => void }) {
  const { step, data, set } = useStep(() => props.id);
  let insert = (_ref: string) => {};
  return (
      <section class="does" onClick={props.onClick} ref={(el) => setTimeout(() => { if (!untrack(() => step().prompt.trim())) el.querySelector<HTMLElement>(".editor__box")?.focus({ preventScroll: true }); }, 60)}>
        <h3>{tr("prompt-label")}</h3>
        <Show when={!step().prompt.trim()}>
          <div class="roles"><span>{tr("start-as")}</span><For each={[["review", tr("role-reviewer")], ["summary", tr("role-summary")], ["plan", tr("role-planner")]]}>{(r) => <button type="button" onClick={() => change((f) => asRole(f, props.id, r[0]!))}>{r[1]}</button>}</For></div>
        </Show>
        <div onFocusOut={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node | null)) return; const s = now().steps[props.id]; const role = s && isDefaultName(s.name) ? roleFor(s.prompt) : undefined; if (role) props.rename(freeName(now(), role)); }}>
        <Editor value={step().prompt} data={data()} onChange={(prompt) => set({ prompt }, "prompt")} api={(add) => (insert = add)} />
        </div>
        {/* right under the instructions: what arrives is the other half of them */}
        <ReceivesSection id={props.id} add={(ref) => insert(ref)} />
      </section>
  );
}

/** What the step may do on this computer. */
export function RightsSection(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  return (
      <section class="rights">
        <h3>{tr("may-do")}</h3>
        <Show when={providerOf(step().provider).canWrite} fallback={<p class="help">{tr("only-answers-note")}</p>}>
        <div class="may" data-warn={wantsToChange(step()) ? "" : undefined}>
          <div class="seg" role="group" aria-label={tr("may-do")}>
            <button type="button" aria-pressed={step().writes ? "false" : "true"} onClick={() => set({ writes: "", commands: false })}>{tr("only-proposes")}</button>
            <button type="button" aria-pressed={step().writes ? "true" : "false"} onClick={() => set({ writes: "**" })}>{tr("changes-files")}</button>
          </div>
          <p>{grantsOf(flow(), step()).commands ? tr("may-commands-note") : step().writes ? tr("may-copy-note") : wantsToChange(step()) ? tr("may-choose-note") : tr("may-read-note")}</p>
        </div>
        </Show>
        <GrantsSection id={props.id} />
      </section>
  );
}
