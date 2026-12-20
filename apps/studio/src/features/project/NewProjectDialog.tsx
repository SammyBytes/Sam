import { createSignal } from "solid-js";
import type { ProjectCreator } from "../../state/project";
import { Button, Field, Panel } from "../../ui";
import "./project.css";

/** Asks for a project name, then for where to put it. Closes itself once the project is open. */
export function NewProjectDialog(props: { creator: ProjectCreator; onClose: () => void }) {
  const [name, setName] = createSignal("");
  const submit = async (event?: Event) => {
    event?.preventDefault();
    if (await props.creator.create(name())) props.onClose();
  };
  return (
    <div class="project-dialog" role="presentation" onClick={(e) => e.target === e.currentTarget && props.onClose()} onKeyDown={(e) => e.key === "Escape" && props.onClose()}>
      <form class="project-dialog__box" role="dialog" aria-modal="true" aria-label="New project" onSubmit={submit}>
        <Panel title="New project" actions={<Button size="sm" variant="ghost" icon="x" label="Close" onClick={props.onClose} />}>
          <Field
            id="project-name"
            label="Project name"
            placeholder="my-flow"
            hint="A folder with this name is created where you choose, with a flow that runs without any keys."
            error={props.creator.error() ?? undefined}
            value={name()}
            disabled={props.creator.busy()}
            onInput={(value) => { setName(value); props.creator.clearError(); }}
          />
          <div class="project-dialog__actions">
            <Button variant="ghost" onClick={props.onClose}>Cancel</Button>
            <Button variant="primary" type="submit" icon="folder" disabled={props.creator.busy()}>Choose location…</Button>
          </div>
        </Panel>
      </form>
    </div>
  );
}
