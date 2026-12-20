import { describe, expect, test } from "bun:test";
import { findCssLiterals, findViolations, layerOf } from "./check-boundaries";

const file = (path: string, text: string) => ({ path, text });

describe("findViolations", () => {
  test("allows imports that follow the rules", () => {
    const files = [
      file("ui/Button.tsx", 'import "./button.css";\nimport { x } from "../tokens/foo";'),
      file("graph/Node.tsx", 'import { Badge } from "../ui";'),
      file("App.tsx", 'import { Panel } from "./ui";\nimport { invoke } from "@tauri-apps/api/core";'),
    ];
    expect(findViolations(files)).toEqual([]);
  });

  test("ui may not depend on graph, state or the app root", () => {
    const problems = findViolations([
      file("ui/Button.tsx", 'import { Node } from "../graph/Node";'),
      file("ui/Panel.tsx", 'import { App } from "../App";'),
    ]);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('"ui" may not import "graph"');
    expect(problems[1]).toContain("app root");
  });

  test("features never import the Tauri host directly", () => {
    const problems = findViolations([file("features/run/Run.tsx", 'import { tauri } from "../../host/tauri";')]);
    expect(problems[0]).toContain('"features" may not import "host"');
  });

  test("domain stays pure", () => {
    expect(findViolations([file("domain/plan.ts", 'import { createSignal } from "../state/x";')])).toHaveLength(1);
  });

  test("only host and the app root may import Tauri", () => {
    const bad = findViolations([file("ui/Icon.tsx", 'import { invoke } from "@tauri-apps/api/core";')]);
    const good = findViolations([file("host/tauri.ts", 'import { invoke } from "@tauri-apps/api/core";')]);
    expect(bad).toHaveLength(1);
    expect(good).toEqual([]);
  });

  test("CSS @import follows the same rules", () => {
    expect(findViolations([file("ui/x.css", '@import "../graph/y.css";')])).toHaveLength(1);
  });
});

describe("findCssLiterals", () => {
  const find = (text: string) => findCssLiterals(file("ui/x.css", text));

  test("accepts token usage and unitless values", () => {
    expect(find(".a { color: var(--text-primary); padding: 0 var(--space-3); opacity: 0.4; flex: 1; }")).toEqual([]);
  });

  test("rejects colors, lengths, durations and easings", () => {
    for (const bad of [
      "color: #fff;",
      "color: rgba(0, 0, 0, 0.5);",
      "padding: 8px;",
      "margin: 1.5rem;",
      "transition: opacity 150ms;",
      "animation-duration: 2s;",
      "transition-timing-function: cubic-bezier(0, 0, 1, 1);",
    ]) {
      expect(find(`.a { ${bad} }`), bad).toHaveLength(1);
    }
  });

  test("ignores comments and names that merely contain digits", () => {
    expect(find("/* 8px #fff 150ms */ .a { grid-area: a2; font-family: var(--font-ui); }")).toEqual([]);
  });
});

test("layerOf maps folders and root files", () => {
  expect(layerOf("ui/Button.tsx")).toBe("ui");
  expect(layerOf("App.tsx")).toBe("app");
});
