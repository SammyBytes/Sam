//! A project is a folder with a flow in it. These commands are all the menu can do with folders.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

/// The name becomes a folder, so it must be a plain one. The menu says the same rule; this is the one that counts.
pub fn plain_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && !name.starts_with('.')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

fn names_in(parent: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(parent) else { return vec![] };
    entries.filter_map(|e| e.ok().map(|e| e.file_name().to_string_lossy().into_owned())).collect()
}

/// `demo`, then `demo-2`, `demo-3`…, whatever the case: a new project never lands on something that exists.
fn free_name(taken: &[String], wanted: &str) -> String {
    let used = |name: &str| taken.iter().any(|t| t.eq_ignore_ascii_case(name));
    if !used(wanted) {
        return wanted.to_owned();
    }
    (2..).map(|n| format!("{wanted}-{n}")).find(|name| !used(name)).unwrap_or_default()
}

fn absolute(path: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(path);
    if path.is_absolute() { Ok(path) } else { Err("That is not a full folder path.".to_owned()) }
}

#[tauri::command]
pub fn home_folder(app: AppHandle) -> Result<String, String> {
    Ok(app.path().home_dir().map_err(|e| e.to_string())?.to_string_lossy().into_owned())
}

/// Where new projects go unless the person chooses elsewhere. Made when the first one is.
#[tauri::command]
pub fn default_project_folder(app: AppHandle) -> Result<String, String> {
    let base = app.path().document_dir().or_else(|_| app.path().home_dir()).map_err(|e| e.to_string())?;
    Ok(base.join("Sam Studio").to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn pick_folder(app: AppHandle) -> Result<Option<String>, String> {
    let Some(folder) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
    Ok(Some(folder.into_path().map_err(|e| e.to_string())?.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn folder_names(parent: String) -> Result<Vec<String>, String> {
    Ok(names_in(&absolute(&parent)?))
}

/// Creates the project's folder with `sam init` and returns its path.
#[tauri::command]
pub async fn new_project(app: AppHandle, parent: String, name: String) -> Result<String, String> {
    if !plain_name(&name) {
        return Err("Use letters, numbers, dots, dashes and underscores only.".to_owned());
    }
    let parent = absolute(&parent)?;
    std::fs::create_dir_all(&parent).map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    let target = parent.join(free_name(&names_in(&parent), &name));
    let printed = crate::sam(&app, &["init", &target.to_string_lossy()]).await?;
    if !printed.ok {
        return Err(if printed.stderr.is_empty() { printed.stdout } else { printed.stderr });
    }
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn folders_exist(paths: Vec<String>) -> Vec<bool> {
    paths.iter().map(|path| Path::new(path).is_dir()).collect()
}

/// Opens a project's folder in the system's file manager. Only folders: nothing is ever run.
#[tauri::command]
pub fn show_folder(path: String) -> Result<(), String> {
    let folder = absolute(&path)?;
    if !folder.is_dir() {
        return Err(format!("{path} is not there any more."));
    }
    let program = if cfg!(target_os = "windows") { "explorer" } else if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    std::process::Command::new(program).arg(folder).spawn().map(|_| ()).map_err(|e| format!("Could not open the folder: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_taken_name_gets_the_next_number() {
        let taken = ["Demo".to_owned(), "demo-2".to_owned()];
        assert_eq!(free_name(&[], "demo"), "demo");
        assert_eq!(free_name(&taken, "demo"), "demo-3");
    }

    #[test]
    fn a_name_is_never_a_path() {
        assert!(plain_name("release-notes_2.0"));
        for bad in ["", ".hidden", "a/b", "a\\b", "..", "with space"] {
            assert!(!plain_name(bad), "{bad}");
        }
    }
}
