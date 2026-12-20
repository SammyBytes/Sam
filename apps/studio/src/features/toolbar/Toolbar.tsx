import { createSignal } from "solid-js";
import type { FlowSession } from "../../state/flow";
import { direction, toggleDirection } from "../../state/orientation";
import { theme, toggleTheme } from "../../state/theme";
import type { SamStatus } from "../../state/sam";
import type { RunSession } from "../../state/run";
import { Badge, Button, Field } from "../../ui";
import { RunMeter } from "./RunMeter";
import "./toolbar.css";

const basename = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** The top bar: where you are (file, flow), what `sam` is running, and the global actions. */
export function Toolbar(props: { sam: SamStatus; session: FlowSession; run: RunSession; problems: number; onProblems: () => void; onPreferences: () => void }) {
  const [input, setInput] = createSignal("");
  const [dryRun, setDryRun] = createSignal(false);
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
      <Button variant="ghost" icon="sliders" label="Preferences" onClick={props.onPreferences} />
      <Button variant="ghost" icon={theme() === "dark" ? "sun" : "moon"} label="Toggle theme" onClick={toggleTheme} />
      <RunMeter run={props.run.state()} />
      <Field id="run-input" label="Flow input" hideLabel placeholder="Input for the flow" value={input()} disabled={props.run.running()} onInput={setInput} />
      <Button variant={dryRun() ? "secondary" : "ghost"} size="sm" disabled={props.run.running()} onClick={() => setDryRun(!dryRun())} label="Dry run: do not call any agent">Dry run</Button>
      {props.run.running() ? (
        <Button variant="secondary" icon="stop" onClick={() => void props.run.cancel()}>Stop</Button>
      ) : (
        <Button variant="signal" icon="play" disabled={!plan()} onClick={() => void props.run.start(input(), dryRun())}>Run</Button>
      )}
    </header>
  );
}
