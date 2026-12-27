// Git on the board: under each agent that changes files hangs its branch — expected, growing, and finally waiting for a decision.
import { providerOf } from "../../core/providers";
import { For, Show, createMemo } from "solid-js";
import { H, W } from "../../core/geometry";
import { cardsByBlock } from "../../core/sb";
import { branches, decide, filesBy, readBranch, reviewing, setReviewing, type Branch } from "../../state/branches";
import { answered } from "./shared";
import { place } from "../../state/motion";
import { run } from "../../state/rehearsal";
import { runner } from "../../state/runner";
import { flow, project, workFolder } from "../../state/store";
import { tr } from "../../i18n";

/** How far below its card a branch hangs. */
const DROP = 46;
/** How many files the node names; the panel has them all. */
const SHOWN = 4;

function GitNode(props: { id: string }) {
  const cards = createMemo(() => cardsByBlock(flow()));
  const running = () => run().on && !run().done && answered(props.id)?.state === "running";
  /** This agent's part of a branch: its own branch whole, or its commits on the run's one. */
  const part = (b: Branch) => (readBranch(b.branch).run ? filesBy(b, b.steps.find((s) => cards()[s.agent] === props.id)?.agent ?? "", running()) : cards()[b.agent] === props.id ? b.files : []);
  const mine = () => branches().filter((b) => (readBranch(b.branch).run ? running() || b.steps.some((s) => cards()[s.agent] === props.id) || b.files.length === 0 : cards()[b.agent] === props.id));
  /** The newest one is drawn; the others are counted. */
  const branch = (): Branch | undefined => mine().at(-1);
  const files = () => (branch() ? part(branch()!) : []);
  /** A run's branch is applied or discarded whole: only the last one to write on it offers to. */
  const decides = () => { const b = branch()!; const last = b.steps.at(-1); return !readBranch(b.branch).run || !last || cards()[last.agent] === props.id || !cards()[last.agent]; };
  const working = () => run().on && !run().done && branch() !== undefined && !branch()!.fate;
  const state = () => (!branch() ? "planned" : branch()!.fate ?? (working() ? "working" : "waiting"));
  const total = (key: "added" | "removed") => files().reduce((sum, f) => sum + f[key], 0);
  const at = () => place(props.id);
  const open = () => { if (!(run().on && run().real)) setReviewing(!reviewing()); };
  return (
    <div class="gitnode" data-state={state()} style={{ transform: `translate(${at().x}px, ${at().y + H}px)`, width: `${W}px` }} onPointerDown={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()}>
      <svg class="gitnode__link" width="60" height={DROP} viewBox={`0 0 60 ${DROP}`} aria-hidden="true">
        <path d={`M 18 0 C 18 ${DROP * 0.6}, 42 ${DROP * 0.4}, 42 ${DROP}`} />
        <circle cx="18" cy="3" r="3.5" />
        <circle cx="42" cy={DROP - 4} r="3.5" />
      </svg>
      <div class="gitnode__box" style={{ "margin-top": `${DROP}px` }}>
        <Show when={branch()} fallback={<p class="gitnode__title"><b>{tr("git-own-branch")}</b><small>{tr("git-on-run")}</small></p>}>
          <button type="button" class="gitnode__title" title={branch()!.branch} onClick={open}>
            <b>⎇ {readBranch(branch()!.branch).run ? tr("git-run-copy") : branch()!.branch.replace("sam/agent-", "").replace(/-\d{10,}-/, " · ")}</b>
            <small>
              {state() === "working" ? tr("git-working") : state() === "applied" ? tr("git-applied") : state() === "discarded" ? "descartada" : files().length ? tr("git-unapplied") : tr("git-nothing")}
              {mine().length > 1 ? tr("and-more", { n: mine().length - 1 }) : ""}
            </small>
          </button>
          <Show when={files().length}>
            <ul>
              <For each={files().slice(0, SHOWN)}>{(f) => <li><i data-status={f.status}>{f.status}</i><span>{f.path.split("/").pop()}</span><em class="more">+{f.added}</em><em class="less">−{f.removed}</em></li>}</For>
            </ul>
            <p class="gitnode__sum">{tr("file-count", { n: files().length })} <em class="more">+{total("added")}</em> <em class="less">−{total("removed")}</em></p>
          </Show>
          <Show when={state() === "waiting" && decides()}>
            <div class="gitnode__actions">
              <Show when={branch()!.files.length}><button type="button" data-main onClick={() => void decide(workFolder()!, "apply", branch()!)}>{tr("apply")}</button></Show>
              <Show when={!(run().on && run().real)}><button type="button" onClick={open}>{tr("view")}</button></Show>
              <button type="button" onClick={() => void decide(workFolder()!, "discard", branch()!)}>{tr("discard")}</button>
            </div>
          </Show>
        </Show>
      </div>
    </div>
  );
}

export function GitNodes() {
  const writers = createMemo(() => Object.values(flow().steps).filter((s) => s.kind === "agent" && s.writes && providerOf(s.provider).canWrite).map((s) => s.id));
  // only where runs are real: a rehearsal on its own has no git
  return (
    <Show when={runner() && project}>
      <For each={writers()}>{(id) => <GitNode id={id} />}</For>
    </Show>
  );
}
