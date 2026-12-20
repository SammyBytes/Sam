import { Button, Icon } from "../../ui";
import "./flow.css";

/** What the window shows before any flow is open: one clear thing to do. */
export function EmptyState(props: { onOpen: () => void }) {
  return (
    <div class="flow-empty">
      <Icon name="folder" size="xl" />
      <h1 class="flow-empty__title">Open a flow</h1>
      <p class="flow-empty__hint">Choose a <code>.sb</code> file to see its agents, checks and branches as a graph.</p>
      <Button variant="primary" icon="folder" onClick={props.onOpen}>Open flow</Button>
    </div>
  );
}
