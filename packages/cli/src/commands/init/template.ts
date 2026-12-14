/**
 * Files written by `sam init`.
 *
 * @remarks
 * The template is intentionally runnable without credentials: it uses the
 * `mock` runner and a schema-validated agent call. It is stored already
 * formatted so `sam fmt --check` passes on a fresh project.
 */
export const SOURCE_FILE = "main.sb";
export const ENV_FILE = ".env.example";

export const SOURCE_TEMPLATE = `edition "2026"

schema Reply {
  message: string
}

agent Assistant {
  runner: mock,
  workspace: "."
}

flow main(prompt: string) {
  let result = use Assistant<Reply>(prompt)

  if (!result.ok) {
    return result
  }

  return result.value.message
}
`;

export const ENV_TEMPLATE = `# Copy the variables your project needs into .env.
# The template agent uses the mock runner, so it runs without credentials.
#
# ANTHROPIC_API_KEY=
# OPENAI_API_KEY=
`;
