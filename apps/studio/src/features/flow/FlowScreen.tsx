import { Match, Show, Switch } from "solid-js";
import { FlowCanvas } from "../../graph/FlowCanvas";
import type { FlowSession } from "../../state/flow";
import { direction } from "../../state/orientation";
import { EmptyState } from "./EmptyState";
import { FlowPicker } from "./FlowPicker";
import { Problem } from "./Problem";

/** The main area: whichever of empty, choosing, drawn or failed applies right now. */
export function FlowScreen(props: { session: FlowSession }) {
  const { session } = props;
  const outcome = () => session.result()?.outcome;
  const failedOutcome = () => {
    const o = outcome();
    return o && !o.ok ? o : null;
  };
  return (
    <Switch>
      <Match when={session.failure()}><Problem message={session.failure() ?? ""} /></Match>
      {/* Keyed: the canvas builds its stores once, so a new graph or direction must remount it. */}
      <Match when={session.graph()} keyed>
        {(graph) => <Show when={direction()} keyed>{(d) => <FlowCanvas graph={graph} direction={d} />}</Show>}
      </Match>
      <Match when={failedOutcome()?.flows.length}>
        <FlowPicker flows={failedOutcome()!.flows} onPick={(flow) => void session.pickFlow(flow)} />
      </Match>
      <Match when={failedOutcome()}><Problem message={failedOutcome()!.message} /></Match>
      <Match when={true}><EmptyState onOpen={() => void session.open()} /></Match>
    </Switch>
  );
}
