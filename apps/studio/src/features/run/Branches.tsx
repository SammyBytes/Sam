// Git, drawn: each agent that changes files leaves your project's line on its own branch, and you decide whether it comes back.
import { For, Show, createSignal } from "solid-js";
import { branches, decide, trouble, type Branch } from "../../state/branches";
import { run } from "../../state/rehearsal";
import { runner } from "../../state/runner";
import { workFolder } from "../../state/store";
import { tr } from "../../i18n";

function File(props: { copy: string; file: Branch["files"][number] }) {
  const [diff, setDiff] = createSignal<string | null>(null);
  const toggle = () => {
    if (diff() !== null) return setDiff(null);
    void runner()!.diff(workFolder()!, props.copy, props.file.path).then(setDiff, (error) => setDiff(String(error)));
  };
  return (
    <li>
      <button type="button" class="branch__file" aria-expanded={diff() === null ? "false" : "true"} onClick={toggle}>
        <b data-status={props.file.status} title={props.file.status === "A" ? "Nuevo" : props.file.status === "D" ? "Borrado" : "Cambiado"}>{props.file.status}</b>
        <span>{props.file.path}</span>
        <em class="more">+{props.file.added}</em><em class="less">−{props.file.removed}</em>
      </button>
      <Show when={diff() !== null}>
        <pre class="branch__diff"><For each={diff()!.split("\n")}>{(line) => <span data-line={line.startsWith("+") && !line.startsWith("+++") ? "more" : line.startsWith("-") && !line.startsWith("---") ? "less" : undefined}>{line || " "}</span>}</For></pre>
      </Show>
    </li>
  );
}

export function Branches() {
  return (
    <Show when={branches().length || trouble()}>
      <section class="tree" aria-label={tr("git-what")}>
        <p class="tree__trunk"><i />{tr("your-project")}</p>
        <For each={branches().map((b) => b.branch)}>
          {(name) => {
            const branch = () => branches().find((b) => b.branch === name)!;
            const working = () => run().on && !run().done && !branch().fate;
            return (
              <Show when={branches().some((b) => b.branch === name)}>
                <article class="branch" data-fate={branch().fate} data-working={working() ? "" : undefined}>
                  <svg class="branch__fork" viewBox="0 0 28 26" aria-hidden="true"><path d="M6 0 C6 18 22 8 22 26" /></svg>
                  <header>
                    <b>{branch().agent}</b>
                    <code title={branch().branch}>⎇ {branch().branch.replace("sam/agent-", "sam/…").replace(/-\d{10,}-/, "-")}</code>
                    <small>{branch().base === "folder" ? tr("from-folder") : tr("from-commit", { base: branch().base })}{branch().fresh ? "" : tr("earlier-run")}</small>
                  </header>
                  <For each={branch().commits.filter((s) => !s.startsWith("sam: "))}>{(subject) => <p class="branch__commit">{subject}</p>}</For>
                  <Show when={branch().files.length} fallback={<p class="branch__none">{working() ? tr("working-on-copy") : tr("no-file-changed")}</p>}>
                    <ul><For each={branch().files}>{(file) => <File copy={branch().path} file={file} />}</For></ul>
                  </Show>
                  <Show when={!branch().fate && !working()}>
                    <div class="branch__actions">
                      <Show when={branch().files.length}><button type="button" class="top__run" onClick={() => void decide(workFolder()!, "apply", branch())}>{tr("apply-to-project")}</button></Show>
                      <button type="button" class="top__button" onClick={() => void runner()!.show(branch().path).catch(() => {})}>{tr("open-copy")}</button>
                      <button type="button" class="top__button" onClick={() => void decide(workFolder()!, "discard", branch())}>{tr("discard")}</button>
                    </div>
                  </Show>
                  <Show when={branch().fate}>
                    <svg class="branch__merge" viewBox="0 0 28 26" aria-hidden="true"><path d="M22 0 C22 18 6 8 6 26" /></svg>
                    <p class="branch__fate">{branch().fate === "applied" ? tr("applied-to-project") : "Descartada"}</p>
                  </Show>
                </article>
              </Show>
            );
          }}
        </For>
        <Show when={trouble()}><p class="log__error" role="alert">{trouble()}</p></Show>
      </section>
    </Show>
  );
}
