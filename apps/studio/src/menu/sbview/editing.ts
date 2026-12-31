// What a person has changed in the file and not saved yet. Nothing is written until they say so, and the last save
// can be taken back. The changes are kept apart from the text, so they are applied to what is on disk now.
import { createSignal } from "solid-js";
import { describe, type Changed } from "../../core/sbview/describe";
import { apply, type Changes, type Name } from "../../core/sbview/edit";
import { backend } from "../backend";

export type Program = { type: string; [key: string]: any };

export function editing(file: string, reload: () => Promise<void>) {
  // read at once by the next change, which signals are not: they show after the batch
  let changes: Changes = {};
  let history: Changes[] = [];
  let disk: { source: string; program: Program } | null = null;
  let before: string | null = null;
  /** What the last save changed, in words. */
  let done: Changed[] = [];
  const [count, setCount] = createSignal(0);
  const [problem, setProblem] = createSignal("");
  const [saved, setSaved] = createSignal(false);
  /** Grows when the values on screen stopped being true, so the panel asks for them again. */
  const [turn, setTurn] = createSignal(0);
  let turns = 0;

  const put = (next: Changes, stale = false) => {
    changes = next;
    setCount(Object.keys(next).length);
    if (stale) setTurn(++turns);
  };
  const drop = () => { history = []; put({}, true); setProblem(""); };

  /** The file as it is now. Changes made over another text are let go: their places are no longer true. */
  function read(source: string, program: Program): void {
    const moved = disk !== null && disk.source !== source;
    disk = { source, program };
    if (moved && count() > 0) { drop(); setProblem("sb-edit-moved"); }
    else if (moved) setTurn(++turns);
  }

  function change(target: string, name: Name, value: string | number | null, original: string | number | null): void {
    const key = `${target}|${name}`;
    const next = { ...changes };
    if (value === null || value === original) delete next[key];
    else next[key] = value;
    // typing in one field is undone in one go
    if (history.length === 0 || !(key in changes)) history.push(changes);
    setSaved(false);
    setProblem("");
    put(next);
  }

  /** The text the changes would leave, or null before the file was read. */
  const draft = (): string | null => (disk ? apply(disk.source, disk.program, changes) : null);

  async function write(after: string, undoing = false, also: Changed[] = []): Promise<boolean> {
    const said = undoing || !disk ? [] : [...describe(disk.program, changes), ...also];
    const was = disk!.source;
    try {
      await backend.saveSb(file, was, after);
    } catch (error) {
      setProblem(String(error instanceof Error ? error.message : error));
      return false;
    }
    before = undoing ? null : was;
    done = said;
    history = [];
    put({});
    setSaved(!undoing);
    setProblem("");
    await reload();
    return true;
  }

  return {
    count, problem, saved, turn, draft, read, change,
    say: setProblem,
    source: () => disk?.source ?? "",
    program: () => disk?.program ?? null,
    previous: () => before,
    /** What is pending, or else what the last save did, in words. */
    changed: (): Changed[] => (disk && Object.keys(changes).length ? describe(disk.program, changes) : done),
    values: () => changes,
    save: () => write(draft()!),
    /** Writes a text made elsewhere, as a new step, with what is pending in it. */
    write,
    /** The last change not saved; with none left, the last save. */
    undo: () => {
      if (count() > 0 || history.length) return put(history.pop() ?? {}, true);
      if (before !== null) void write(before, true);
    },
    discard: drop,
  };
}
export type Editing = ReturnType<typeof editing>;
