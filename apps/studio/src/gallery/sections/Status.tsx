import { Badge, Button, Panel, type Status as StatusName } from "../../ui";
import { Section } from "../Section";

const STATUSES: [StatusName, string][] = [
  ["idle", "Waiting"],
  ["running", "Running"],
  ["ok", "Done"],
  ["error", "Failed"],
  ["warn", "Retrying"],
];

export function Status() {
  return (
    <Section title="Status and surfaces">
      <div class="gallery__row">
        {STATUSES.map(([status, text]) => <Badge status={status}>{text}</Badge>)}
      </div>
      <div class="gallery__panels">
        <Panel title="Run summary" actions={<Button size="sm" variant="ghost" icon="x" label="Close" />}>
          3 steps finished in 4.2 s.
        </Panel>
        <Panel>A panel without a header.</Panel>
      </div>
    </Section>
  );
}
