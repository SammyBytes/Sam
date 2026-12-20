import { expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import type { FileDrag, SamHost } from "../host";
import { createFileDrop } from "./drop";

function setup(canOpen = true) {
  let send: (drag: FileDrag) => void = () => {};
  let stopped = false;
  const host = {
    onFileDrag: (handler: (d: FileDrag) => void) => ((send = handler), () => (stopped = true)),
  } as unknown as SamHost;
  const opened: string[] = [];
  return { host, opened, send: (d: FileDrag) => send(d), stopped: () => stopped, options: { open: (p: string) => void opened.push(p), canOpen: () => canOpen } };
}

test.skipIf(isServer)("dropping a .sb file opens it", () => {
  createRoot((dispose) => {
    const t = setup();
    const drop = createFileDrop(t.host, t.options);
    t.send({ type: "enter", paths: ["/x/a.sb"] });
    flush();
    expect(drop.over()).toBe("open");
    t.send({ type: "drop", paths: ["/x/a.sb"] });
    flush();
    expect(t.opened).toEqual(["/x/a.sb"]);
    expect(drop.over()).toBeNull();
    expect(drop.rejected()).toBeNull();
    dispose();
  });
});

test.skipIf(isServer)("with several files, the first .sb is opened and the rest are ignored", () => {
  createRoot((dispose) => {
    const t = setup();
    createFileDrop(t.host, t.options);
    t.send({ type: "drop", paths: ["/x/notes.txt", "C:\\flows\\B.SB", "/x/c.sb"] });
    expect(t.opened).toEqual(["C:\\flows\\B.SB"]);
    dispose();
  });
});

test.skipIf(isServer)("a file that is not a flow is refused, with its name", () => {
  createRoot((dispose) => {
    const t = setup();
    const drop = createFileDrop(t.host, t.options);
    t.send({ type: "enter", paths: ["/x/notes.txt"] });
    flush();
    expect(drop.over()).toBe("refuse");
    t.send({ type: "drop", paths: ["/x/notes.txt"] });
    flush();
    expect(t.opened).toEqual([]);
    expect(drop.rejected()).toBe("notes.txt is not a .sb file.");
    drop.dismiss();
    flush();
    expect(drop.rejected()).toBeNull();
    dispose();
  });
});

test.skipIf(isServer)("nothing opens while a run is in progress", () => {
  createRoot((dispose) => {
    const t = setup(false);
    const drop = createFileDrop(t.host, t.options);
    t.send({ type: "enter", paths: ["/x/a.sb"] });
    flush();
    expect(drop.over()).toBe("refuse");
    t.send({ type: "drop", paths: ["/x/a.sb"] });
    flush();
    expect(t.opened).toEqual([]);
    expect(drop.rejected()).toBe("Stop the run before opening another flow.");
    dispose();
  });
});

test.skipIf(isServer)("leaving cancels the highlight, and disposing stops listening", () => {
  createRoot((dispose) => {
    const t = setup();
    const drop = createFileDrop(t.host, t.options);
    t.send({ type: "enter", paths: ["/x/a.sb"] });
    t.send({ type: "leave", paths: [] });
    flush();
    expect(drop.over()).toBeNull();
    dispose();
    expect(t.stopped()).toBe(true);
  });
});
