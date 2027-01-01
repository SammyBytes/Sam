// What the step does: the instructions and what it may touch.

import { For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { asRole } from "../../../core/compose";
import { freeName } from "../../../core/graph";
import { isDefaultName } from "../../../core/providers";
import { roleFor } from "../../../core/rules";
import { change, now } from "../../../state/store";
import { Editor } from "../../editor/PromptEditor";
import { useStep, type Can } from "../shared";
import { ReceivesSection } from "./ReceivesSection";
import { tr } from "../../../i18n";

export function TaskSection(props: { id: string; rename: (name: string) => void; can?: Can; /** What this call sends, shown before what the agent is told. */ message?: JSX.Element }) {
  const { step, data, set } = useStep(() => props.id);
  let insert = (_ref: string) => {};
  return (
      <section class="does">
        {props.message}
        {/* a file may hold the instructions elsewhere, and still let the message be written here */}
        {/* beside a message of its own, how the agent behaves is a second matter: shut until asked */}
        <Show when={props.message} fallback={told()}>
          <details class="does__aside"><summary>{tr("msg-instructions")}<small>{tr("msg-instructions-note")}</small></summary>{told()}</details>
        </Show>
      </section>
  );
  function told() {
    return (
        <div class="does__told" inert={Boolean(props.can && !props.can.has("prompt"))} ref={(el) => setTimeout(() => { if (!props.message && !untrack(() => step().prompt.trim())) el.querySelector<HTMLElement>(".editor__box")?.focus({ preventScroll: true }); }, 60)}>
        <Show when={!props.message}><h3>{tr("prompt-label")}</h3></Show>
        <Show when={!step().prompt.trim() && !props.can}>
          <div class="roles"><span>{tr("start-as")}</span><For each={[["review", tr("role-reviewer")], ["summary", tr("role-summary")], ["plan", tr("role-planner")]]}>{(r) => <button type="button" onClick={() => change((f) => asRole(f, props.id, r[0]!))}>{r[1]}</button>}</For></div>
        </Show>
        <div onFocusOut={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node | null)) return; const s = now().steps[props.id]; const role = s && isDefaultName(s.name) ? roleFor(s.prompt) : undefined; if (role) props.rename(freeName(now(), role)); }}>
        <Editor value={step().prompt} data={data()} onChange={(prompt) => set({ prompt }, "prompt")} api={(add) => (insert = add)} />
        </div>
        {/* right under the instructions: what arrives is the other half of them */}
        {/* a file says what arrives in the call itself, not here */}
        <Show when={!props.can}><ReceivesSection id={props.id} add={(ref) => insert(ref)} /></Show>
        </div>
    );
  }
}

/** What the step may do on this computer. */
