//! Which agents are already on this computer, so the person starts with what they have.
//! Only looks for the programs and asks them their version: no keys are read and nothing leaves the machine.

use std::io::Read;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde::Serialize;

const PATIENCE: Duration = Duration::from_secs(15);
/// `agy` asks its service for the models and the quota, which takes longer than the rest.
const ONLINE_PATIENCE: Duration = Duration::from_secs(45);

#[derive(Serialize)]
pub struct Found {
    id: &'static str,
    installed: bool,
    version: Option<String>,
    /// Ollama only: whether its server answers on this computer.
    running: Option<bool>,
    /// The models it can run right now (Ollama and OpenCode; Claude Code does not list them).
    models: Vec<String>,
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

/// What `program argument` prints, or `None` if it does not answer in time.
fn ask(program: &Path, argument: &str) -> Option<String> {
    ask_within(program, argument, PATIENCE)
}

fn ask_within(program: &Path, argument: &str, patience: Duration) -> Option<String> {
    let mut command = Command::new(program);
    command.arg(argument).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    // without this, Windows flashes a console window for each one
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000);
    let mut child = command.spawn().ok()?;
    // read while it runs: a long list would fill the pipe and the program would never finish
    let mut pipe = child.stdout.take()?;
    let reader = std::thread::spawn(move || {
        let mut text = String::new();
        pipe.read_to_string(&mut text).map(|_| text)
    });
    let started = Instant::now();
    while child.try_wait().ok()?.is_none() {
        if started.elapsed() > patience {
            let _ = child.kill();
            let _ = child.wait();
            return None;
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    reader.join().ok()?.ok()
}

/// The `provider/model` lines of `opencode models`, whatever else it prints.
fn opencode_models(list: &str) -> Vec<String> {
    list.lines().map(str::trim).filter(|line| line.contains('/') && !line.contains(char::is_whitespace)).map(str::to_owned).collect()
}

/// The ids of `agy models`: each line is an id, a tab and its name.
fn antigravity_ids(list: &str) -> Vec<String> {
    list.lines().filter_map(|line| line.split_once('\t')).map(|(id, _)| id.trim()).filter(|id| !id.is_empty() && !id.contains(char::is_whitespace)).map(str::to_owned).collect()
}

/// The first column of `ollama list`, without its heading.
fn model_names(list: &str) -> Vec<String> {
    list.lines().skip(1).filter_map(|line| line.split_whitespace().next()).map(str::to_owned).collect()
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
    // side by side: one slow program does not delay the others
    std::thread::scope(|scope| {
        let looking = ["claude", "antigravity", "opencode", "ollama"].map(|id| {
            let folders = &folders;
            scope.spawn(move || {
            let program = find(if id == "antigravity" { "agy" } else { id }, folders);
            let running = (id == "ollama").then(|| {
                TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], 11434)), Duration::from_millis(300)).is_ok()
            });
            // Ollama may be running from a place not searched: answering is as good as being found
            let version = program.as_deref().and_then(|p| ask(p, "--version")).and_then(|text| number(&text));
            let models = match (&program, id, running) {
                (Some(p), "ollama", Some(true)) => ask(p, "list").map(|text| model_names(&text)).unwrap_or_default(),
                (Some(p), "opencode", _) => ask(p, "models").map(|text| opencode_models(&text)).unwrap_or_default(),
                _ => vec![],
            };
            Found { id, installed: program.is_some() || running == Some(true), version, running, models }
            })
        });
        looking.into_iter().filter_map(|one| one.join().ok()).collect()
    })
}

#[tauri::command]
pub async fn detect_agents() -> Result<Vec<Found>, String> {
    tauri::async_runtime::spawn_blocking(look).await.map_err(|e| e.to_string())
}

/// What `agy models` offers. Asked apart: it goes to its service and would hold up everything else.
#[tauri::command]
pub async fn agy_models() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| find("agy", &folders()).and_then(|program| ask_within(&program, "models", ONLINE_PATIENCE)).map(|text| antigravity_ids(&text)).unwrap_or_default()).await.map_err(|e| e.to_string())
}

/// The account's Antigravity quota, as `agy usage` prints it.
#[tauri::command]
pub async fn agy_quota() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| find("agy", &folders()).and_then(|program| ask_within(&program, "usage", ONLINE_PATIENCE)).unwrap_or_default()).await.map_err(|e| e.to_string())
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
    fn the_downloaded_models_are_read_from_the_list() {
        let list = "NAME                 ID      SIZE\nllama3.2:1b          baf6    1.3 GB\nme/commit:mini       90e2    2.5 GB\n";
        assert_eq!(model_names(list), ["llama3.2:1b", "me/commit:mini"]);
        assert!(model_names("").is_empty());
    }

    #[test]
    fn opencode_lines_that_are_not_models_are_left_out() {
        let list = "Available models:\nollama/llama3.2:1b\n opencode-go/kimi-k3 \nsee https://x.y/z for more\n";
        assert_eq!(opencode_models(list), ["ollama/llama3.2:1b", "opencode-go/kimi-k3"]);
    }

    #[test]
    fn antigravity_models_are_the_ids_of_the_list() {
        let list = "gemini-4-hydrogen-low\tGemini Hydrogen (Low)\nFetching available models...\n";
        assert_eq!(antigravity_ids(list), ["gemini-4-hydrogen-low"]);
    }

    #[test]
    fn a_program_is_only_looked_for_in_full_folders() {
        assert_eq!(find("sh", &[PathBuf::from("bin")]), None);
    }
}
