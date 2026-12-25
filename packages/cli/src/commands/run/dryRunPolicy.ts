/**
 * Synthetic outcomes used by `sam run --dry-run`.
 *
 * @remarks
 * A dry run needs a decision for every agent and check it would execute. By
 * default every effect succeeds. A selector can flip the default or force a
 * named declaration to pass or fail, so the flow follows the branch the caller
 * wants to inspect.
 */
export type SyntheticOutcome = "pass" | "fail";

const OUTCOMES: readonly SyntheticOutcome[] = ["pass", "fail"];

/** Outcome selector for one kind of declaration. */
export interface OutcomeSelector {
  /** Outcome used when no named override matches. */
  default: SyntheticOutcome;
  /** Per-declaration outcomes. */
  overrides: Map<string, SyntheticOutcome>;
}

/** Outcome selectors for checks and agents. */
export interface DryRunOutcomePolicy {
  checks: OutcomeSelector;
  agents: OutcomeSelector;
  /** Absent means every call passes. */
  apis?: OutcomeSelector;
  /** Absent means every approval is given. */
  approvals?: OutcomeSelector;
}

/** Names declared in the parsed program, used to reject typos. */
export interface DeclaredNames {
  checks: readonly string[];
  agents: readonly string[];
  apis?: readonly string[];
}

/** The selector text was not a valid `pass`, `fail` or `Name:outcome` list. */
export class InvalidDryRunOutcomeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidDryRunOutcomeError";
  }
}

function parseOutcome(value: string, flag: string): SyntheticOutcome {
  const outcome = value.trim();
  if (!OUTCOMES.includes(outcome as SyntheticOutcome)) {
    throw new InvalidDryRunOutcomeError(
      `${flag} expects 'pass' or 'fail', got '${value}'.`,
    );
  }
  return outcome as SyntheticOutcome;
}

/**
 * Parses a selector such as `fail`, `fail,Smoke:pass` or `Tests:fail`.
 *
 * @remarks
 * Entries are comma-separated. An entry without a colon changes the default;
 * an entry `Name:outcome` overrides one declared check or agent. Later entries
 * win, but repeating the same name is reported as an error to keep the flag
 * unambiguous.
 *
 * @param raw - Flag value, or `undefined` when the flag is absent.
 * @param flag - Flag name used in error messages.
 * @returns The parsed selector; absent flag means "everything passes".
 * @throws `InvalidDryRunOutcomeError` for malformed entries.
 */
export function parseOutcomeSelector(
  raw: string | undefined,
  flag: string,
): OutcomeSelector {
  const selector: OutcomeSelector = {
    default: "pass",
    overrides: new Map(),
  };
  if (raw === undefined) return selector;

  for (const entry of raw.split(",")) {
    const text = entry.trim();
    if (text === "") {
      throw new InvalidDryRunOutcomeError(`${flag} contains an empty entry.`);
    }

    const separator = text.indexOf(":");
    if (separator === -1) {
      selector.default = parseOutcome(text, flag);
      continue;
    }

    const name = text.slice(0, separator).trim();
    if (name === "") {
      throw new InvalidDryRunOutcomeError(
        `${flag} has an entry without a name: '${text}'.`,
      );
    }
    if (selector.overrides.has(name)) {
      throw new InvalidDryRunOutcomeError(
        `${flag} repeats '${name}'.`,
      );
    }

    selector.overrides.set(
      name,
      parseOutcome(text.slice(separator + 1), flag),
    );
  }

  return selector;
}

/** Resolves the outcome of one declaration. */
export function outcomeFor(
  selector: OutcomeSelector,
  name: string | undefined,
): SyntheticOutcome {
  if (name !== undefined) {
    const override = selector.overrides.get(name);
    if (override !== undefined) return override;
  }
  return selector.default;
}

/**
 * Rejects overrides that name a declaration the program does not contain.
 *
 * @param policy - Parsed outcome policy.
 * @param declared - Names present in the program.
 * @throws `InvalidDryRunOutcomeError` for unknown names, with the known ones.
 */
export function validatePolicyNames(
  policy: DryRunOutcomePolicy,
  declared: DeclaredNames,
): void {
  validateSelectorNames(policy.checks, declared.checks, "--dry-run-check", "check");
  validateSelectorNames(policy.agents, declared.agents, "--dry-run-agent", "agent");
  if (policy.apis) validateSelectorNames(policy.apis, declared.apis ?? [], "--dry-run-api", "api");
}

function validateSelectorNames(
  selector: OutcomeSelector,
  declared: readonly string[],
  flag: string,
  kind: string,
): void {
  for (const name of selector.overrides.keys()) {
    if (declared.includes(name)) continue;
    const known =
      declared.length === 0 ? "none declared" : declared.join(", ");
    throw new InvalidDryRunOutcomeError(
      `${flag}: unknown ${kind} '${name}' (${known}).`,
    );
  }
}
