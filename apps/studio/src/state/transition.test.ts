import { afterEach, expect, test } from "bun:test";
import { withTransition } from "./transition";

const g = globalThis as unknown as { document?: unknown; matchMedia?: unknown };
afterEach(() => {
  delete g.document;
  delete g.matchMedia;
});

test("with no document (tests, servers) the change just happens", () => {
  let done = false;
  withTransition(() => (done = true));
  expect(done).toBe(true);
});

test("without View Transitions, or when motion is reduced, the change just happens", () => {
  g.matchMedia = () => ({ matches: false });
  g.document = {};
  let a = false;
  withTransition(() => (a = true));
  expect(a).toBe(true);
  let called = false;
  g.matchMedia = () => ({ matches: true });
  g.document = { startViewTransition: () => (called = true) };
  let b = false;
  withTransition(() => (b = true));
  expect(b).toBe(true);
  expect(called).toBe(false);
});

test("a transition aborted by the next one is not an unhandled error", async () => {
  g.matchMedia = () => ({ matches: false });
  g.document = {
    startViewTransition(callback: () => void) {
      callback();
      const aborted = () => Promise.reject(new DOMException("Old view transition aborted by new view transition.", "AbortError"));
      return { ready: aborted(), finished: aborted(), updateCallbackDone: Promise.resolve() };
    },
  };
  withTransition(() => {});
  withTransition(() => {});
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(true).toBe(true); // reaching here means bun did not fail the run on an unhandled rejection
});
