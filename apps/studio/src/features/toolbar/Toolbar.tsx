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
const unsetHelp = (names: string[]): string =>
  `This flow reads ${names.join(", ")}, which ${names.length === 1 ? "is" : "are"} not set for Sam Studio, so a run that reaches it will fail. Set ${names.length === 1 ? "it" : "them"} in the terminal that starts Sam Studio.`;

export function Toolbar(props: { sam: SamStatus; session: FlowSession; run: RunSession; problems: number; onProblems: () => void; onPreferences: () => void }) {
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
      {props.session.unset().length > 0 && (
        <span class="toolbar__unset" tabindex="0" role="status" aria-label={unsetHelp(props.session.unset())} title={unsetHelp(props.session.unset())}>
          <Badge status="warn">{props.session.unset().length} {props.session.unset().length === 1 ? "variable" : "variables"} missing</Badge>
        </span>
      )}
      <Button variant="secondary" icon="folder" onClick={() => void props.session.open()}>Open</Button>
      {plan() && (
        <span class="toolbar__tour" data-tour="edit"><Button variant={props.session.arrange.editing() ? "secondary" : "ghost"} icon="pencil" label={props.session.arrange.editing() ? "Done editing" : "Edit the flow"} onClick={() => { props.session.arrange.toggleEditing(); if (props.session.arrange.editing()) void props.session.editing.ensureAst(); }} /></span>
      )}
      {plan() && props.session.arrange.editing() && (
        <span class="toolbar__enter">
          <Button variant="ghost" icon="undo" label="Undo" disabled={!props.session.editing.canUndo()} onClick={() => void props.session.editing.undo()} />
          <Button variant="ghost" icon="redo" label="Redo" disabled={!props.session.editing.canRedo()} onClick={() => void props.session.editing.redo()} />
        </span>
      )}
      {props.session.unsaved() && <Button variant="secondary" size="sm"  onClick={() => void props.session.editing.save()}>{props.session.editing.saving() ? "Saving…" : "Save"}</Button>}
      {plan() && props.session.arrange.editing() && props.session.arrange.moved(plan()!, direction()) && (
        <Button variant="ghost" size="sm" onClick={() => props.session.arrange.reset(plan()!, direction())} label="Put the cards back in the automatic layout">Reset layout</Button>
      )}
      <Button variant="ghost" icon={direction() === "down" ? "columns" : "rows"} label={direction() === "down" ? "Read left to right" : "Read top to bottom"} onClick={toggleDirection} />
      <Button variant="ghost" icon="sliders" label="Preferences" onClick={props.onPreferences} />
      <Button variant="ghost" icon={theme() === "dark" ? "sun" : "moon"} label="Toggle theme" onClick={toggleTheme} />
      <RunMeter run={props.run.state()} />
      <Field id="run-input" label="Flow input" hideLabel placeholder="Input for the flow" value={props.run.input()} disabled={props.run.running()} onInput={props.run.setInput} />
      <span class="toolbar__tour" data-tour="run">
      <Button variant="secondary" size="sm" disabled={!plan() || props.run.running()} onClick={() => void props.run.start(props.run.input(), true)} label="Dry run: run the flow without calling any agent">Dry run</Button>
      {props.run.running() ? (
        <Button variant="secondary" icon="stop" onClick={() => void props.run.cancel()}>Stop</Button>
      ) : (
        <Button variant="signal" icon="play" disabled={!plan()} onClick={() => void props.run.start(props.run.input(), false)}>Run</Button>
      )}
      </span>
    </header>
  );
}
