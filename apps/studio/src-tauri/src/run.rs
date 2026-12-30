//! Runs a project's flow for real. The keys go from the keychain to `sam`'s environment without passing through the window.

use std::collections::HashMap;

use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use tauri_plugin_shell::process::{Command, CommandEvent};
use tauri_plugin_shell::ShellExt;

use crate::{detect, keys, projects, sbfile, Running, MOST_RUNS};

/// Saves the flow, then `sam run main.sb` in the project's folder, sending each line of the event stream.
///
/// `work` is the folder the agents work in, when it is not the project's own.
///
/// `wanted` says which saved key goes in which variable of the `.sb`; both must be key names.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn run_project(app: AppHandle, running: State<'_, Running>, run_id: String, folder: String, name: String, flow: String, sb: String, work: Option<String>, input: String, wanted: HashMap<String, String>, token_limit: Option<u64>, on_token_limit: Option<String>, on_line: Channel<String>) -> Result<(), String> {
    projects::save_project_flow(folder.clone(), name.clone(), flow, Some(sb), false)?;
    let mut file = projects::sb_of(&name)?;
    let mut at = projects::absolute(&folder)?;
    if let Some(work) = work {
        file = at.join(file).to_string_lossy().into_owned();
        at = projects::absolute(&work)?;
        if !at.is_dir() {
            return Err(format!("{work} is not there any more."));
        }
    }
    let env = tauri::async_runtime::spawn_blocking(move || keys::environment(&wanted)).await.map_err(|e| e.to_string())??;

    let command = app
        .shell()
        .sidecar("sam")
        .map_err(|e| e.to_string())?
        // cancelling must stop the agents sam started, not just sam
        .set_process_group(true)
        .current_dir(&at)
        // the window never writes to stdin, so without --no-stdin an empty input would wait forever
        // the person's own window shows their data as it is
        .args(["run", &file, "--events-verbose", "--reveal", "--no-stdin", "--approve-stdin"])
        .args(token_limit.map(|n| format!("--token-limit={n}")))
        // only the one other choice there is gets through
        .args((token_limit.is_some() && on_token_limit.as_deref() == Some("warn")).then_some("--on-token-limit=warn"))
        .args(["--", &input]);
    follow(command, env, None, &running, run_id, on_line).await
}

/// Runs a `.sb` someone wrote, where it is: `sam run <file>` in its folder. The file is not written.
///
/// The flow's arguments go in by its input, not on the command line, where other programs could read them.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn run_sb(app: AppHandle, running: State<'_, Running>, run_id: String, path: String, flow: String, args: Vec<String>, dry: bool, wanted: HashMap<String, String>, on_line: Channel<String>) -> Result<(), String> {
    let file = sbfile::flow_file(&path)?;
    if !flow_name(&flow) {
        return Err(format!("{flow} is not a flow's name."));
    }
    let env = tauri::async_runtime::spawn_blocking(move || keys::environment(&wanted)).await.map_err(|e| e.to_string())??;
    let command = app
        .shell()
        .sidecar("sam")
        .map_err(|e| e.to_string())?
        .set_process_group(true)
        .current_dir(file.parent().ok_or("That file is in no folder.")?)
        .args(["run", &file.to_string_lossy(), &format!("--flow={flow}"), "--events-verbose", "--reveal", "--no-stdin", "--args-stdin", "--approve-stdin"])
        .args(dry.then_some("--dry-run"));
    let first = format!("{}\n", serde_json::to_string(&args).map_err(|e| e.to_string())?);
    follow(command, env, Some(first), &running, run_id, on_line).await
}

/// A name `sam` accepts for a flow, so nothing else is taken for an option.
fn flow_name(name: &str) -> bool {
    !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') && !name.starts_with(|c: char| c.is_ascii_digit())
}

/// Starts it, writes `first` to its input, and sends on each line it prints until it ends.
async fn follow(mut command: Command, env: HashMap<String, String>, first: Option<String>, running: &Running, run_id: String, on_line: Channel<String>) -> Result<(), String> {
    // an app opened from the desktop may not see `claude` or `opencode`
    if let Ok(path) = std::env::join_paths(detect::folders()) {
        command = command.env("PATH", path);
    }
    let (mut events, mut child) = command.envs(env).spawn().map_err(|e| e.to_string())?;
    if let Some(first) = first {
        child.write(first.as_bytes()).map_err(|e| e.to_string())?;
    }

    {
        let mut all = running.0.lock().map_err(|e| e.to_string())?;
        if all.contains_key(&run_id) || all.len() >= MOST_RUNS {
            let _ = child.kill();
            return Err(format!("{MOST_RUNS} runs are already in progress."));
        }
        all.insert(run_id.clone(), child);
    }

    let (mut printed, mut stderr, mut code) = (false, String::new(), None);
    while let Some(event) = events.recv().await {
        match event {
            CommandEvent::Stdout(bytes) => {
                printed = true;
                let _ = on_line.send(String::from_utf8_lossy(&bytes).trim_end().to_owned());
            }
            CommandEvent::Stderr(bytes) if stderr.len() < 4096 => stderr.push_str(&String::from_utf8_lossy(&bytes)),
            CommandEvent::Error(message) => stderr.push_str(&message),
            CommandEvent::Terminated(payload) => {
                code = payload.code;
                break;
            }
            _ => {}
        }
    }
    if let Ok(mut all) = running.0.lock() {
        all.remove(&run_id);
    }
    // a stopped run ends by signal (no code); anything else that failed without a word is an error
    if !printed && code.is_some_and(|c| c != 0) {
        return Err(stderr.trim().to_owned());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_flow_name_becomes_an_option_value() {
        assert!(flow_name("main") && flow_name("_review2"));
        assert!(!flow_name("") && !flow_name("--dry-run") && !flow_name("a b") && !flow_name("2x"));
    }
}
