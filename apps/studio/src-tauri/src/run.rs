//! Runs a project's flow for real. The keys go from the keychain to `sam`'s environment without passing through the window.

use std::collections::HashMap;

use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use tauri_plugin_shell::process::CommandEvent;
use tauri_plugin_shell::ShellExt;

use crate::{detect, keys, projects, Running, MOST_RUNS};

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

    let mut command = app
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
    // an app opened from the desktop may not see `claude` or `opencode`
    if let Ok(path) = std::env::join_paths(detect::folders()) {
        command = command.env("PATH", path);
    }
    let (mut events, child) = command.envs(env).spawn().map_err(|e| e.to_string())?;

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
