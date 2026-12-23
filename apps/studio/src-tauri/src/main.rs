// Prevents an extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod copies;
mod detect;
mod keys;
mod projects;
mod run;

use std::sync::Mutex;

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_shell::{
    process::{CommandChild, CommandEvent},
    ShellExt,
};

/// What `sam` printed, untouched. The frontend validates and types it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RawLoad {
    /// Stdout of `sam check --json`: a report, also when the source has errors.
    check: Option<String>,
    /// Stdout of `sam plan --json --full`, when there is a plan.
    plan: Option<String>,
    /// Why there is no plan (sam's message), when there is none.
    plan_error: Option<String>,
    /// Stdout of `sam ast`, only when the text of a flow is inspected (the editor needs the positions).
    ast: Option<String>,
}

struct Printed {
    ok: bool,
    stdout: String,
    stderr: String,
}

/// Runs the bundled `sam` sidecar. The webview never gets shell access: it can
/// only call the commands below.
async fn sam(app: &AppHandle, args: &[&str]) -> Result<Printed, String> {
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

#[tauri::command]
async fn sam_version(app: AppHandle) -> Result<String, String> {
    let printed = sam(&app, &["--version"]).await?;
    if printed.ok { Ok(printed.stdout) } else { Err(printed.stderr) }
}

/// Asks the user for a `.sb` file. `None` when they cancel.
#[tauri::command]
async fn open_flow(app: AppHandle) -> Option<String> {
    let file = app
        .dialog()
        .file()
        .add_filter("Sam flow", &["sb"])
        .blocking_pick_file()?;
    file.into_path().ok().map(|p| p.to_string_lossy().into_owned())
}

/// Checks a `.sb` file and plans one of its flows (the entry flow when `flow` is `None`).
///
/// Only absolute paths to `.sb` files are accepted, so a path can never be read
/// by `sam` as an option.
#[tauri::command]
async fn load_flow(app: AppHandle, path: String, flow: Option<String>) -> Result<RawLoad, String> {
    let file = std::path::Path::new(&path);
    if !file.is_absolute() || file.extension().and_then(|e| e.to_str()) != Some("sb") {
        return Err("Choose a .sb file.".to_owned());
    }
    if !file.is_file() {
        return Err(format!("{path} no longer exists."));
    }
    analyze(&app, &path, flow.as_deref()).await
}

/// `sam check` and `sam plan` on a file that exists.
async fn analyze(app: &AppHandle, path: &str, flow: Option<&str>) -> Result<RawLoad, String> {
    let check = sam(app, &["check", path, "--json"]).await?;
    let mut plan_args = vec!["plan", path, "--json", "--full"];
    if let Some(name) = flow {
        plan_args.extend(["--flow", name]);
    }
    let plan = sam(app, &plan_args).await?;

    let (plan_json, plan_error) = if plan.ok {
        (Some(plan.stdout), None)
    } else {
        let message = if plan.stderr.is_empty() { plan.stdout } else { plan.stderr };
        (None, Some(message))
    };

    Ok(RawLoad {
        check: Some(check.stdout).filter(|s| !s.is_empty()),
        plan: plan_json,
        plan_error,
        ast: None,
    })
}

/// Checks and plans text that is not saved yet, as if it were the file at `path`.
///
/// sam only reads files, so the text goes to a hidden sibling of `path` (relative paths inside the flow, such as
/// `system_prompt_file`, then resolve as they will once saved) and is removed straight after.
#[tauri::command]
async fn inspect_text(app: AppHandle, path: String, text: String, flow: Option<String>) -> Result<RawLoad, String> {
    let file = std::path::Path::new(&path);
    if !file.is_absolute() || file.extension().and_then(|e| e.to_str()) != Some("sb") {
        return Err("Choose a .sb file.".to_owned());
    }
    let name = file.file_stem().and_then(|s| s.to_str()).unwrap_or("flow");
    let temp = file.with_file_name(format!(".{name}.studio-edit.sb"));
    let temp_path = temp.to_string_lossy().into_owned();
    std::fs::write(&temp, &text).map_err(|e| format!("Could not check the change: {e}"))?;
    let result = async {
        let mut load = analyze(&app, &temp_path, flow.as_deref()).await?;
        let ast = sam(&app, &["ast", &temp_path]).await?;
        load.ast = Some(ast.stdout).filter(|_| ast.ok);
        Ok(load)
    }
    .await;
    let _ = std::fs::remove_file(&temp);
    result
}

/// Saves the text of a flow. Only an existing `.sb` file can be written, and it is replaced whole or not at all.
#[tauri::command]
fn write_flow(path: String, text: String) -> Result<(), String> {
    let file = std::path::Path::new(&path);
    if !file.is_absolute() || file.extension().and_then(|e| e.to_str()) != Some("sb") || !file.is_file() {
        return Err("Choose a .sb file that exists.".to_owned());
    }
    let temp = file.with_extension("sb.studio-save");
    std::fs::write(&temp, text).map_err(|e| format!("Could not save {path}: {e}"))?;
    std::fs::rename(&temp, file).map_err(|e| {
        let _ = std::fs::remove_file(&temp);
        format!("Could not save {path}: {e}")
    })
}

/// Creates a project (`sam init`) in a new folder named `name`, inside a folder the person chooses.
///
/// Returns the path of its `main.sb`, or `None` when they cancel the folder dialog.
/// The name is checked here too: it becomes a folder, so it must be a plain name.
#[tauri::command]
async fn create_project(app: AppHandle, name: String) -> Result<Option<String>, String> {
    if !projects::plain_name(&name) {
        return Err("Use letters, numbers, dots, dashes and underscores only.".to_owned());
    }
    let Some(parent) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
    let parent = parent.into_path().map_err(|e| e.to_string())?;
    let target = parent.join(&name);
    let printed = sam(&app, &["init", &target.to_string_lossy()]).await?;
    if !printed.ok {
        let message = if printed.stderr.is_empty() { printed.stdout } else { printed.stderr };
        return Err(message);
    }
    Ok(Some(target.join("main.sb").to_string_lossy().into_owned()))
}

/// The example flows that ship with the app, as absolute paths, sorted.
#[tauri::command]
fn list_examples(app: AppHandle) -> Result<Vec<String>, String> {
    let dir = app.path().resource_dir().map_err(|e| e.to_string())?.join("examples");
    let Ok(entries) = std::fs::read_dir(dir) else { return Ok(vec![]) };
    let mut paths: Vec<String> = entries
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| path.extension().and_then(|e| e.to_str()) == Some("sb"))
        .map(|path| path.to_string_lossy().into_owned())
        .collect();
    paths.sort();
    Ok(paths)
}

/// The text of a flow file.
#[tauri::command]
fn read_flow(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("Could not read {path}: {e}"))
}

/// Where a flow's card positions live: right next to it, `<file>.sb.layout.json`. Nothing else can be read or written through this.
fn layout_file(path: &str) -> Result<std::path::PathBuf, String> {
    let file = std::path::Path::new(path);
    if !file.is_absolute() || file.extension().and_then(|e| e.to_str()) != Some("sb") {
        return Err("Choose a .sb file.".to_owned());
    }
    Ok(std::path::PathBuf::from(format!("{path}.layout.json")))
}

/// The saved card positions of a flow, or nothing when there are none.
#[tauri::command]
fn read_layout(path: String) -> Result<Option<String>, String> {
    match std::fs::read_to_string(layout_file(&path)?) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Saves the card positions of a flow; no text removes the file.
#[tauri::command]
fn write_layout(path: String, text: Option<String>) -> Result<(), String> {
    let file = layout_file(&path)?;
    match text {
        Some(text) if text.len() <= 1_000_000 => std::fs::write(&file, text).map_err(|e| e.to_string()),
        Some(_) => Err("The layout is too large to save.".to_owned()),
        None => match std::fs::remove_file(&file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        },
    }
}

/// Of these environment variable names, the ones that are not set or are empty. Values never leave this function.
#[tauri::command]
fn unset_env(names: Vec<String>) -> Vec<String> {
    names.into_iter().filter(|name| std::env::var_os(name).map_or(true, |value| value.is_empty())).collect()
}

/// The runs in progress, by the id the window gave each: kept so they can be cancelled. The window decides how many
/// may run at once (a preference); this is only a ceiling so a bug there cannot start processes without end.
#[derive(Default)]
struct Running(Mutex<std::collections::HashMap<String, CommandChild>>);

const MOST_RUNS: usize = 8;

/// Runs a flow with `sam run --events` and sends each line of the event stream to `on_line`.
///
/// Returns when the run ends. If `sam` fails before it prints any event (a compile
/// error, bad arguments), the error is its message. `args` follow `--`, so they are
/// never read as options.
#[tauri::command]
async fn run_flow(
    app: AppHandle,
    running: State<'_, Running>,
    run_id: String,
    path: String,
    flow: Option<String>,
    args: Vec<String>,
    dry_run: bool,
    on_line: Channel<String>,
) -> Result<(), String> {
    let file = std::path::Path::new(&path);
    if !file.is_absolute() || file.extension().and_then(|e| e.to_str()) != Some("sb") {
        return Err("Choose a .sb file.".to_owned());
    }

    // Verbose: the operator sees what each agent was asked and answered. It stays on this machine and is never logged.
    // `--no-stdin`: the window keeps sam's stdin open and never writes to it, so without it an empty input waits forever.
    let mut argv = vec!["run".to_owned(), path, "--events-verbose".to_owned(), "--no-stdin".to_owned()];
    if dry_run {
        argv.push("--dry-run".to_owned());
    }
    if let Some(name) = flow {
        argv.push(format!("--flow={name}"));
    }
    argv.push("--".to_owned());
    argv.extend(args);

    let (mut events, child) = app
        .shell()
        .sidecar("sam")
        .map_err(|e| e.to_string())?
        // sam starts the agent runners: cancelling must stop the whole group, not just sam.
        .set_process_group(true)
        .args(argv)
        .spawn()
        .map_err(|e| e.to_string())?;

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
    // A cancelled run ends by signal (no code); anything else that failed silently is an error.
    if !printed && code.is_some_and(|c| c != 0) {
        return Err(stderr.trim().to_owned());
    }
    Ok(())
}

/// Stops a run, together with the agent processes it started.
#[tauri::command]
fn cancel_run(running: State<'_, Running>, run_id: String) -> Result<(), String> {
    let child = running.0.lock().map_err(|e| e.to_string())?.remove(&run_id);
    match child {
        Some(child) => child.kill().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

fn main() {
    tauri::Builder::default()
        .manage(Running::default())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![sam_version, open_flow, load_flow, create_project, list_examples, read_flow, inspect_text, write_flow, read_layout, write_layout, unset_env, run_flow, cancel_run, projects::home_folder, projects::default_project_folder, projects::pick_folder, projects::folder_names, projects::new_project, projects::folders_exist, projects::show_folder, projects::read_project_flow, projects::save_project_flow, detect::detect_agents, keys::save_key, keys::remove_key, keys::saved_keys, run::run_project, copies::project_has_history, copies::start_project_history, copies::agent_changes, copies::change_diff, copies::apply_changes, copies::discard_changes])
        .run(tauri::generate_context!())
        .expect("failed to run Sam Studio");
}
