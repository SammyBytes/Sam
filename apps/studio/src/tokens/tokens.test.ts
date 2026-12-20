import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderCss, type TokenFile, type TokenTree } from "./generate";

const file: TokenFile = JSON.parse(readFileSync(join(import.meta.dir, "tokens.json"), "utf8"));

const leaf = (tree: TokenTree, path: string[]): string | undefined => {
  const node = path.reduce<unknown>((acc, key) => (acc as TokenTree | undefined)?.[key], tree);
  return (node as { $value?: string } | undefined)?.$value;
};

/** Follows `{refs}` until a literal value is reached. */
function value(theme: "dark" | "light", name: string): string {
  const path = name.split(".");
  const raw = leaf(file.theme[theme], path) ?? leaf(file.primitive, path) ?? leaf(file.semantic, path);
  if (raw === undefined) throw new Error(`Unknown token ${name}`);
  const ref = raw.match(/^\{([^}]+)\}$/);
  return ref ? value(theme, ref[1]!) : raw;
}

const channel = (c: number): number => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const names = (tree: TokenTree, path: string[] = []): string[] =>
  Object.entries(tree).flatMap(([k, n]) =>
    "$value" in n ? [[...path, k].join(".")] : names(n as TokenTree, [...path, k]),
  );

describe("tokens", () => {
  test("tokens.css is generated from tokens.json", () => {
    const committed = readFileSync(join(import.meta.dir, "tokens.css"), "utf8");
    expect(committed.replaceAll("\r\n", "\n")).toBe(renderCss(file));
  });

  test("light and dark define exactly the same tokens", () => {
    expect(names(file.theme.light).sort()).toEqual(names(file.theme.dark).sort());
  });

  test("every reference resolves", () => {
    const all = [file.primitive, file.semantic, file.theme.dark, file.theme.light];
    for (const tree of all) {
      for (const name of names(tree)) {
        const raw = leaf(tree, name.split("."))!;
        for (const [, ref] of raw.matchAll(/\{([^}]+)\}/g)) {
          const found = [file.primitive, file.semantic].some((t) => leaf(t, ref!.split(".")) !== undefined);
          expect(found, `${name} -> {${ref}}`).toBe(true);
        }
      }
    }
  });

  test("motion collapses to zero for reduced-motion users", () => {
    const css = renderCss(file);
    const media = css.slice(css.indexOf("@media (prefers-reduced-motion"));
    for (const n of names(file.primitive.duration as TokenTree)) {
      expect(media).toContain(`--duration-${n}: 0ms`);
    }
  });

  for (const theme of ["dark", "light"] as const) {
    test(`${theme}: text meets WCAG AA on every surface`, () => {
      for (const text of ["text.primary", "text.secondary"]) {
        for (const surface of ["surface.base", "surface.raised", "surface.overlay"]) {
          const ratio = contrast(value(theme, text), value(theme, surface));
          expect(ratio, `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    test(`${theme}: tertiary text, status colors and focus ring are visible (3:1)`, () => {
      const on = value(theme, "surface.base");
      for (const token of ["text.tertiary", "status.running", "status.ok", "status.error", "status.warn", "focus.ring"]) {
        expect(contrast(value(theme, token), on), token).toBeGreaterThanOrEqual(3);
      }
    });

    test(`${theme}: inverse text reads on the accent endpoints`, () => {
      expect(contrast(value(theme, "text.inverse"), value(theme, "accent.to"))).toBeGreaterThanOrEqual(3);
    });
  }
});
