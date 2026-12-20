import type { FlowSession } from "../../state/flow";
import { direction, toggleDirection } from "../../state/orientation";
import { theme, toggleTheme } from "../../state/theme";
import type { SamStatus } from "../../state/sam";
import { Badge, Button } from "../../ui";
import "./toolbar.css";

const basename = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** The top bar: where you are (file, flow), what `sam` is running, and the global actions. */
export function Toolbar(props: { sam: SamStatus; session: FlowSession; problems: number; onProblems: () => void }) {
  const plan = () => {
    const outcome = props.session.result()?.outcome;
    return outcome?.ok ? outcome.plan : null;
  };

  return (
    <header class="toolbar">
      <span class="toolbar__brand">Sam Studio</span>
      <Badge status={props.sam.status}>{props.sam.text}</Badge>
      {props.session.result() && (
        <span class="toolbar__where">
          {basename(props.session.result()!.path)}
          {plan() && <> <span class="toolbar__flow">{plan()!.flow}</span></>}
        </span>
      )}
      <span class="toolbar__spacer" />
      {props.problems > 0 && <Button variant="ghost" size="sm" onClick={props.onProblems}>{props.problems} {props.problems === 1 ? "problem" : "problems"}</Button>}
      <Button variant="secondary" icon="folder" onClick={() => void props.session.open()}>Open</Button>
      <Button variant="ghost" icon={direction() === "down" ? "columns" : "rows"} label={direction() === "down" ? "Read left to right" : "Read top to bottom"} onClick={toggleDirection} />
      <Button variant="ghost" icon={theme() === "dark" ? "sun" : "moon"} label="Toggle theme" onClick={toggleTheme} />
      <Button variant="signal" icon="play" disabled>Run</Button>
    </header>
  );
}
