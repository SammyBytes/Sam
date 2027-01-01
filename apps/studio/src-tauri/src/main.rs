// Prevents an extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod copies;
mod detect;
mod folder;
mod keys;
mod models;
mod projects;
mod run;
mod sbfile;
mod update;

use std::sync::Mutex;

use tauri::{AppHandle, State};
use tauri_plugin_shell::{process::CommandChild, ShellExt};

pub(crate) struct Printed {
    pub(crate) ok: bool,
    pub(crate) stdout: String,
    pub(crate) stderr: String,
}

/// Runs the bundled `sam` sidecar. The webview never gets shell access: it can
/// only call the commands below.
pub(crate) async fn sam(app: &AppHandle, args: &[&str]) -> Result<Printed, String> {
    let output = app
        .shell()
        .sidecar("sam")
        .map_err(|e| e.to_string())?
        .args(args)
        .output()
        .await
        .map_err(|e| e.to_string())?;
    Ok(Printed {
        ok: output.status.success(),
        stdout: String::from_utf8_lossy(&output.stdout).trim().to_owned(),
        stderr: String::from_utf8_lossy(&output.stderr).trim().to_owned(),
    })
}

/// The runs in progress, by the id the window gave each: kept so they can be cancelled. The window decides how many
/// may run at once (a preference); this is only a ceiling so a bug there cannot start processes without end.
#[derive(Default)]
struct Running(Mutex<std::collections::HashMap<String, CommandChild>>);

const MOST_RUNS: usize = 8;

/// Stops a run, together with the agent processes it started.
#[tauri::command]
fn cancel_run(running: State<'_, Running>, run_id: String) -> Result<(), String> {
    let child = running.0.lock().map_err(|e| e.to_string())?.remove(&run_id);
    match child {
        Some(child) => child.kill().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// Answers the question a run is waiting on. Only a number and a yes or no reach its input.
#[tauri::command]
fn answer_run(running: State<'_, Running>, run_id: String, id: u64, approved: bool) -> Result<(), String> {
    let mut all = running.0.lock().map_err(|e| e.to_string())?;
    let Some(child) = all.get_mut(&run_id) else { return Ok(()) };
    child.write(format!("{{\"id\":{id},\"approved\":{approved}}}\n").as_bytes()).map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .manage(Running::default())
        .manage(update::Downloaded::default())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![cancel_run, answer_run, projects::home_folder, projects::default_project_folder, projects::pick_folder, projects::folder_names, projects::new_project, projects::folders_exist, projects::show_folder, projects::read_project_flow, projects::save_project_flow, projects::list_flows, projects::remove_flow, projects::save_run, projects::list_runs, sbfile::pick_sb, sbfile::read_sb, sbfile::parse_sb, sbfile::save_sb, detect::detect_agents,
            detect::agy_quota,
            detect::agy_models, models::list_models, keys::save_key, keys::remove_key, keys::saved_keys, run::run_project, run::run_sb, folder::folder_info, folder::pick_files, folder::attach, folder::save_text, copies::project_has_history, copies::agent_changes,
            copies::folder_changes, copies::change_diff, copies::apply_changes, copies::discard_changes,
            update::check_update, update::download_update, update::install_update])
        .run(tauri::generate_context!())
        .expect("failed to run Sam Studio");
}
