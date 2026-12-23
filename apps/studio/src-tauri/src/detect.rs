//! Which agents are already on this computer, so the person starts with what they have.
//! Only looks for the programs and asks them their version: no keys are read and nothing leaves the machine.

use std::io::Read;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde::Serialize;

const PATIENCE: Duration = Duration::from_secs(5);

#[derive(Serialize)]
pub struct Found {
    id: &'static str,
    installed: bool,
    version: Option<String>,
    /// Ollama only: whether its server answers on this computer.
    running: Option<bool>,
}

/// An app opened from the desktop often has a shorter `PATH` than a terminal: the usual install folders are added.
pub(crate) fn folders() -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    if let Some(home) = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from) {
        list.extend([".local/bin", ".claude/local", ".opencode/bin", ".bun/bin", ".npm-global/bin", "AppData/Roaming/npm"].map(|d| home.join(d)));
    }
    list.extend(["/usr/local/bin", "/opt/homebrew/bin"].map(PathBuf::from));
    list
}

fn find(name: &str, folders: &[PathBuf]) -> Option<PathBuf> {
    let names: Vec<String> = if cfg!(windows) { ["exe", "cmd", "bat"].iter().map(|e| format!("{name}.{e}")).collect() } else { vec![name.to_owned()] };
    folders.iter().filter(|f| f.is_absolute()).flat_map(|f| names.iter().map(move |n| f.join(n))).find(|p| p.is_file())
}

/// The first line of `program --version`, or `None` if it does not answer in time.
fn version(program: &Path) -> Option<String> {
    let mut command = Command::new(program);
    command.arg("--version").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    // without this, Windows flashes a console window for each one
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000);
    let mut child = command.spawn().ok()?;
    let started = Instant::now();
    while child.try_wait().ok()?.is_none() {
        if started.elapsed() > PATIENCE {
            let _ = child.kill();
            let _ = child.wait();
            return None;
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    let mut text = String::new();
    child.stdout.take()?.read_to_string(&mut text).ok()?;
    number(&text)
}

/// `2.1.4 (Claude Code)` and `ollama version is 0.5.7` both come down to the number.
fn number(text: &str) -> Option<String> {
    text.split_whitespace()
        .map(|word| word.trim_start_matches('v'))
        .find(|word| word.starts_with(|c: char| c.is_ascii_digit()) && word.contains('.'))
        .map(str::to_owned)
}

fn look() -> Vec<Found> {
    let folders = folders();
    ["claude", "opencode", "ollama"]
        .into_iter()
        .map(|id| {
            let program = find(id, &folders);
            let running = (id == "ollama").then(|| {
                TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], 11434)), Duration::from_millis(300)).is_ok()
            });
            // Ollama may be running from a place not searched: answering is as good as being found
            Found { id, installed: program.is_some() || running == Some(true), version: program.as_deref().and_then(version), running }
        })
        .collect()
}

#[tauri::command]
pub async fn detect_agents() -> Result<Vec<Found>, String> {
    tauri::async_runtime::spawn_blocking(look).await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_version_is_the_number_in_what_the_program_says() {
        assert_eq!(number("2.1.4 (Claude Code)\n").as_deref(), Some("2.1.4"));
        assert_eq!(number("ollama version is 0.5.7").as_deref(), Some("0.5.7"));
        assert_eq!(number("opencode v1.0").as_deref(), Some("1.0"));
        assert_eq!(number("no idea"), None);
    }

    #[test]
    fn a_program_is_only_looked_for_in_full_folders() {
        assert_eq!(find("sh", &[PathBuf::from("bin")]), None);
    }
}
