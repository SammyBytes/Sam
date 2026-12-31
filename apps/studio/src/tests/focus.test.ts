import { describe, expect, test } from "bun:test";
import { showTabFor, tab, TAB_ICON, TABS } from "../state/tabs";

const read = (path: string) => Bun.file(new URL(`../${path}`, import.meta.url)).text();

describe("the panel's side tabs and focus mode", () => {
  test("every tab has an icon and a name in both languages", async () => {
    for (const lang of ["en", "es"]) {
      const said = await read(`i18n/${lang}.ftl`);
      for (const name of TABS) {
        expect(TAB_ICON[name]).toBeTruthy();
        expect(said).toContain(`\ntab-${name} = `);
      }
    }
  });
  test("a guide that points at the model opens its tab", async () => {
    showTabFor(".bench .who");
    await Promise.resolve();
    const { flush } = await import("solid-js");
    flush();
    expect(tab()).toBe("model");
  });
  test("the frame the menu stretches is the one that asked, from this app only", async () => {
    const menu = await read("menu/main.tsx");
    expect(menu).toContain("event.origin !== window.location.origin");
    expect(menu).toContain("f.contentWindow === event.source");
    expect(await read("state/focus.ts")).toContain("window.location.origin");
  });
});
