import { createSignal } from "solid-js";
import { applyEdits, type Edit, RewriteError } from "../domain/rewrite/edit";
import type { Block } from "../domain/rewrite/properties";
import type { Inspected, LoadResult, SamHost } from "../host";

export type Ast = { body: Block[] };
const MOST_UNDO = 200;
const AUTOSAVE_AFTER_MS = 800;

/** What the flow session lends the editor: where the file is and the text and plan on screen. */
export type Editable = {
  path: () => string | null;
  flowName: () => string | undefined;
  source: () => string;
  setSource: (text: string) => void;
  setResult: (result: LoadResult) => void;
  autosave: () => boolean;
};

/** Why sam would not take this text, in one line, or `null` when it is fine. */
function refusal(inspected: Inspected): string | null {
  const error = inspected.diagnostics.find((d) => d.severity === "error");
  if (error) return `${error.message} (line ${error.line})`;
  if (!inspected.outcome.ok) return inspected.outcome.message;
  return inspected.ast === null ? "sam could not read the change." : null;
}

/**
 * Changing the open flow: each change is a few edits to the file's text, checked by sam before it is taken
 * (a change sam refuses leaves everything as it was), with undo, redo, save and optional auto-save.
 */
export function createEditing(host: SamHost, flow: Editable) {
  const [saved, setSaved] = createSignal<string | null>(null);
  const [problem, setProblem] = createSignal<string | null>(null);
  const [saving, setSaving] = createSignal(false);
  const [depth, setDepth] = createSignal({ undo: 0, redo: 0 });
  const undoStack: string[] = [];
  const redoStack: string[] = [];
  const [astSignal, setAst] = createSignal<Ast | null>(null);
  let ast: Ast | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const sizes = () => setDepth({ undo: undoStack.length, redo: redoStack.length });
  /** One change at a time, in the order they were asked for: a fast typist must not interleave two checks. */
  const inOrder = <T>(job: () => Promise<T>): Promise<T> => (queue = queue.then(job, job)) as Promise<T>;

  /** A file was loaded: its text is what is on disk. */
  function opened(text: string | null): void {
    clearTimeout(timer);
    undoStack.length = redoStack.length = 0;
    ast = null;
    setAst(null);
    sizes();
    setSaved(text);
    setProblem(null);
  }

  async function take(next: string): Promise<string | null> {
    const path = flow.path();
    if (!path) return "Nothing is open.";
    let inspected: Inspected;
    try {
      inspected = await host.inspectText(path, next, flow.flowName());
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    const why = refusal(inspected);
    if (why) return why;
    ast = inspected.ast as Ast;
    setAst(ast);
    flow.setSource(next);
    flow.setResult(inspected);
    return null;
  }

  function later(): void {
    clearTimeout(timer);
    if (flow.autosave()) timer = setTimeout(() => void save(), AUTOSAVE_AFTER_MS);
  }

  async function save(): Promise<void> {
    const path = flow.path();
    const text = flow.source();
    if (!path || saved() === null || text === saved()) return;
    clearTimeout(timer);
    setSaving(true);
    try {
      await host.writeFlow(path, text);
      setSaved(text);
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  /** Reads sam's AST of the open text once, when editing starts, so the panel can show the settings. */
  const ensureAst = (): Promise<void> =>
    inOrder(async () => {
      const path = flow.path();
      if (ast || !path) return;
      try {
        const first = await host.inspectText(path, flow.source(), flow.flowName());
        if (!refusal(first)) {
          ast = first.ast as Ast;
          setAst(ast);
        } else setProblem(refusal(first));
      } catch (error) {
        setProblem(error instanceof Error ? error.message : String(error));
      }
    });

  return {
    opened,
    ensureAst,
    /** sam's AST of the text on screen, once it has been read. */
    ast: astSignal,
    /** The last thing sam or the file system refused, in plain words; cleared by the next change that works. */
    problem,
    saving,
    /** Whether the text on screen differs from the file. */
    unsaved: (): boolean => saved() !== null && flow.source() !== saved(),
    canUndo: (): boolean => depth().undo > 0,
    canRedo: (): boolean => depth().redo > 0,
    save,
    /** Applies `make`'s edits to the text. Returns why not (also kept in `problem`) or `null`. */
    edit: (make: (text: string, ast: Ast) => Edit[]): Promise<string | null> =>
      inOrder(async () => {
        const text = flow.source();
        const path = flow.path();
        if (!path) return "Nothing is open.";
        try {
          if (!ast) {
            const first = await host.inspectText(path, text, flow.flowName());
            const why = refusal(first);
            if (why) throw new RewriteError(why);
            ast = first.ast as Ast;
            setAst(ast);
          }
          const next = applyEdits(text, make(text, ast));
          if (next === text) return null;
          const why = await take(next);
          if (why) {
            setProblem(why);
            return why;
          }
          undoStack.push(text);
          if (undoStack.length > MOST_UNDO) undoStack.shift();
          redoStack.length = 0;
          sizes();
          setProblem(null);
          later();
          return null;
        } catch (error) {
          const why = error instanceof Error ? error.message : String(error);
          setProblem(why);
          return why;
        }
      }),
    undo: (): Promise<void> =>
      inOrder(async () => {
        const previous = undoStack.pop();
        if (previous === undefined) return;
        const current = flow.source();
        if ((await take(previous)) === null) redoStack.push(current);
        else undoStack.push(previous);
        sizes();
        later();
      }),
    redo: (): Promise<void> =>
      inOrder(async () => {
        const next = redoStack.pop();
        if (next === undefined) return;
        const current = flow.source();
        if ((await take(next)) === null) undoStack.push(current);
        else redoStack.push(next);
        sizes();
        later();
      }),
  };
}

export type Editing = ReturnType<typeof createEditing>;
