import { describe, expect, test } from "bun:test";
import { findCssLiterals, findViolations, layerOf } from "./check-boundaries";

const file = (path: string, text: string) => ({ path, text });

describe("findViolations", () => {
  test("allows imports that follow the rules", () => {
    const files = [
      file("features/run/Run.tsx", 'import { change } from "../../state/store";'),
      file("menu/runner.ts", 'import { invoke } from "@tauri-apps/api/core";'),
      file("app.tsx", 'import { Card } from "./features/canvas/Card";'),
    ];
    expect(findViolations(files)).toEqual([]);
  });

  test("core knows nothing of the interface", () => {
    const problems = findViolations([file("core/rules.ts", 'import { change } from "../state/store";')]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('"core" may not import "state"');
  });

  test("only the menu touches Tauri", () => {
    const problems = findViolations([file("features/run/Run.tsx", 'import { invoke } from "@tauri-apps/api/core";')]);
    expect(problems[0]).toContain('"features" may not import Tauri');
  });

  test("a folder is told from a file of the root", () => {
    expect(layerOf("core/sb.ts")).toBe("core");
    expect(layerOf("app.tsx")).toBe("app");
  });
});

describe("findCssLiterals", () => {
  test("a colour or a curve written in a sheet is reported", () => {
    const found = findCssLiterals(file("styles/x.css", ".a { color: #fff; }\n.b { transition: all 1s cubic-bezier(0, 0, 1, 1); }"));
    expect(found).toHaveLength(2);
  });
  test("tokens and comments pass", () => {
    expect(findCssLiterals(file("styles/x.css", "/* #fff */ .a { color: var(--text-primary); width: 12px; }"))).toEqual([]);
  });
});
