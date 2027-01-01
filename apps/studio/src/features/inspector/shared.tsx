// What every panel of a step needs: its live data, how to change it and the data it can read.

import { createMemo, For } from "solid-js";
import { dataFor, pretty } from "../../core/data";
import { patch } from "../../core/graph";
import type { DataType } from "../../core/schema";
import type { Step } from "../../core/types";
import { change, flow, setHint } from "../../state/store";
import { tr } from "../../i18n";

/**
 * The parts of a panel that can be changed, when the step comes from a file that does not allow them all. Without it
 * everything can, as in a project.
 */
export type Can = ReadonlySet<"prompt" | "model" | "budget" | "limit" | "command" | "question" | "rights">;

export function useStep(id: () => string) {
  const step = createMemo(() => flow().steps[id()]!);
  const data = createMemo(() => dataFor(flow(), id()));
  const set = (fields: Partial<Step>, tag = "") => change((f) => patch(f, id(), fields), tag && `${id()}-${tag}`);
  return { step, data, set };
}

/** The data of earlier steps as buttons; pointing at one lights up the card it comes from. */
export function Chips(props: { data: ReturnType<typeof dataFor>; pick: (ref: string) => void; only?: DataType; chosen?: string }) {
  const shown = () => props.data.filter((d) => !props.only || d.type === props.only);
  return (
      <div class="chips">
        <For each={shown()} fallback={<p class="empty">{props.only === "array" ? tr("no-list-yet") : tr("connect-for-data")}</p>}>
          {(d) => (
            <button type="button" class="chip" data-type={d.type} data-on={props.chosen === d.ref ? "" : undefined} onPointerEnter={() => setHint(d.step.id)} onPointerLeave={() => setHint(null)} onClick={() => props.pick(d.ref)}>
              {pretty(d.ref)}
            </button>
          )}
        </For>
      </div>
  );
}

/** What a file lets be changed of a step's answer: the fields it reads elsewhere stay as they are. */
export type Shaped = { used: Record<string, string[]>; shared: number };
