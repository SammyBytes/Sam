// Using the flow without Studio: the program, how to run it, and what it needs from the computer.
import { Show, createSignal } from "solid-js";
import { keysNeeded, toSb } from "../../core/sb";
import { problems } from "../../core/rules";
import { flowName } from "../../state/disk";
import { runner, usesGit } from "../../state/runner";
import { flow, project } from "../../state/store";
import { tr } from "../../i18n";

function Block(props: { label: string; text: string }) {
  const [copied, setCopied] = createSignal(false);
  return (
    <section class="export__block">
      <header><h3>{props.label}</h3><button type="button" class="top__button" onClick={() => void navigator.clipboard.writeText(props.text).then(() => setCopied(true))}>{copied() ? tr("copied") : tr("copy")}</button></header>
      <pre>{props.text}</pre>
    </section>
  );
}

export function Export() {
  const ready = () => Object.values(flow().steps).some((s) => s.kind === "agent") && problems(flow()).length === 0;
  const file = flowName ? `flows/${flowName}.sb` : "main.sb";
  // Claude Code signs in by itself: its key is optional
  const keys = () => keysNeeded(flow()).map((n) => n.variable).filter((v) => v !== "ANTHROPIC_API_KEY");
  return (
    <div class="export">
      <h2>{tr("export-title")}</h2>
      <Show when={ready()} fallback={<p>{tr("export-incomplete")}</p>}>
        <p>{project ? tr("export-saved", { file }) : tr("export-no-folder")}</p>
        <Show when={project}>
          <Block label={tr("export-command")} text={`cd "${project}"\nsam run ${file} "${tr("export-your-text")}"`} />
          <p>{tr("export-needs-sam")} <code>github.com/SammyBytes/Sam/releases</code></p>
        </Show>
        <Show when={keys().length}>
          <Block label={tr("export-keys")} text={keys().map((k) => `export ${k}="…"`).join("\n")} />
          <p>{tr("export-keys-why")}</p>
        </Show>
        <Block label={file} text={toSb(flow(), { git: usesGit() })} />
        <Show when={project}><p>{tr("export-hand")}</p></Show>
      </Show>
      <Show when={project && runner()}><footer><button type="button" class="top__button" onClick={() => void runner()!.show(project!)}>{tr("export-folder")}</button></footer></Show>
    </div>
  );
}
