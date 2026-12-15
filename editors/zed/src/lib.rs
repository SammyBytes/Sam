use zed_extension_api::{self as zed, LanguageServerId, Result, Worktree};

/// Zed extension that starts the Sam language server (`sam lsp`).
///
/// The extension is intentionally thin: diagnostics, symbols, hover and
/// formatting all come from the Sam binary, so Zed and `sam check` agree.
struct SamExtension;

impl zed::Extension for SamExtension {
    fn new() -> Self {
        Self
    }

    fn language_server_command(
        &mut self,
        _language_server_id: &LanguageServerId,
        worktree: &Worktree,
    ) -> Result<zed::Command> {
        let command = worktree.which("sam").ok_or_else(|| {
            "Sam was not found on PATH. Install the Sam CLI with \
             `bun run build:bin`, put the `sam` binary on PATH, then restart Zed."
                .to_string()
        })?;

        Ok(zed::Command {
            command,
            args: vec!["lsp".to_string()],
            env: worktree.shell_env(),
        })
    }
}

zed::register_extension!(SamExtension);
