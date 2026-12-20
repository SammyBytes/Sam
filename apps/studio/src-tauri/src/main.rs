// Prevents an extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_shell::ShellExt;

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

    let check = sam(&app, &["check", &path, "--json"]).await?;
    let mut plan_args = vec!["plan", &path, "--json", "--full"];
    if let Some(name) = flow.as_deref() {
        plan_args.extend(["--flow", name]);
    }
    let plan = sam(&app, &plan_args).await?;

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
    })
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![sam_version, open_flow, load_flow])
        .run(tauri::generate_context!())
        .expect("failed to run Sam Studio");
}
