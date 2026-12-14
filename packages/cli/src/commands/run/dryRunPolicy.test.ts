import { describe, expect, test } from "bun:test";
import {
  InvalidDryRunOutcomeError,
  outcomeFor,
  parseOutcomeSelector,
  validatePolicyNames,
} from "./dryRunPolicy";

describe("parseOutcomeSelector", () => {
  test("defaults to pass when the flag is absent", () => {
    const selector = parseOutcomeSelector(undefined, "--dry-run-check");

    expect(selector.default).toBe("pass");
    expect(selector.overrides.size).toBe(0);
  });

  test("accepts a global outcome", () => {
    const selector = parseOutcomeSelector("fail", "--dry-run-check");

    expect(selector.default).toBe("fail");
  });

  test("accepts a named override without changing the default", () => {
    const selector = parseOutcomeSelector("Tests:fail", "--dry-run-check");

    expect(selector.default).toBe("pass");
    expect(selector.overrides.get("Tests")).toBe("fail");
  });

  test("accepts a global outcome with named exceptions", () => {
    const selector = parseOutcomeSelector(
      "fail,Smoke:pass, Lint:fail",
      "--dry-run-check",
    );

    expect(selector.default).toBe("fail");
    expect(selector.overrides.get("Smoke")).toBe("pass");
    expect(selector.overrides.get("Lint")).toBe("fail");
  });

  test("rejects an unknown outcome", () => {
    expect(() => parseOutcomeSelector("maybe", "--dry-run-check")).toThrow(
      InvalidDryRunOutcomeError,
    );
  });

  test("rejects empty entries and unnamed overrides", () => {
    expect(() => parseOutcomeSelector("fail,", "--dry-run-check")).toThrow(
      InvalidDryRunOutcomeError,
    );
    expect(() => parseOutcomeSelector(":fail", "--dry-run-check")).toThrow(
      InvalidDryRunOutcomeError,
    );
  });

  test("rejects repeated names", () => {
    expect(() =>
      parseOutcomeSelector("Tests:fail,Tests:pass", "--dry-run-check"),
    ).toThrow(InvalidDryRunOutcomeError);
  });
});

describe("outcomeFor", () => {
  test("prefers the named override over the default", () => {
    const selector = parseOutcomeSelector("Tests:fail", "--dry-run-check");

    expect(outcomeFor(selector, "Tests")).toBe("fail");
    expect(outcomeFor(selector, "Other")).toBe("pass");
  });
});

describe("validatePolicyNames", () => {
  test("accepts declared names and the global default", () => {
    const checks = parseOutcomeSelector("fail,Tests:pass", "--dry-run-check");
    const agents = parseOutcomeSelector("Fixer:fail", "--dry-run-agent");

    expect(() =>
      validatePolicyNames(
        { checks, agents },
        { checks: ["Tests"], agents: ["Fixer"] },
      ),
    ).not.toThrow();
  });

  test("rejects an unknown check with the declared names in the message", () => {
    const checks = parseOutcomeSelector("Nope:fail", "--dry-run-check");

    expect(() =>
      validatePolicyNames(
        { checks, agents: parseOutcomeSelector(undefined, "--dry-run-agent") },
        { checks: ["Tests"], agents: [] },
      ),
    ).toThrow("unknown check 'Nope' (Tests)");
  });

  test("reports an empty declaration list", () => {
    const agents = parseOutcomeSelector("Fixer:fail", "--dry-run-agent");

    expect(() =>
      validatePolicyNames(
        { checks: parseOutcomeSelector(undefined, "--dry-run-check"), agents },
        { checks: [], agents: [] },
      ),
    ).toThrow("(none declared)");
  });
});
