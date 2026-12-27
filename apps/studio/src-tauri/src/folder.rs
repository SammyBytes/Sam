//! What there is for the agents in the folder they will work in, and choosing files of it.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::projects;

/// Enough to say "there is something to read"; counting a whole disk would be of no use.
const MOST: usize = 500;

#[derive(Serialize, Debug, PartialEq)]
pub struct Info {
    files: usize,
    /// Changes git has not committed: a copy made from the history does not have them.
    unsaved: usize,
}

/// Studio's own files are not something to work on.
fn ours(name: &str) -> bool {
    name == "flow.json" || name.ends_with(".flow.json") || name.ends_with(".sb") || name == ".env.example"
}

fn count(folder: &Path, depth: usize, found: &mut usize) {
    let Ok(entries) = std::fs::read_dir(folder) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if *found >= MOST {
            return;
        }
        match entry.file_type() {
            Ok(kind) if kind.is_dir() && depth < 6 && !name.starts_with('.') && name != "node_modules" && name != "target" => count(&entry.path(), depth + 1, found),
            Ok(kind) if kind.is_file() && !ours(&name) => *found += 1,
            _ => {}
        }
    }
}

fn info(folder: &Path) -> Info {
    let mut files = 0;
    count(folder, 0, &mut files);
    let status = Command::new("git").arg("-C").arg(folder).args(["status", "--porcelain", "--", "."]).output();
    let unsaved = status.ok().filter(|o| o.status.success()).map_or(0, |o| String::from_utf8_lossy(&o.stdout).lines().count());
    Info { files, unsaved }
}

#[tauri::command]
pub async fn folder_info(folder: String) -> Result<Info, String> {
    let folder = projects::absolute(&folder)?;
    if !folder.is_dir() {
        return Err(format!("{} is not there any more.", folder.display()));
    }
    tauri::async_runtime::spawn_blocking(move || info(&folder)).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn pick_files(app: AppHandle, folder: String) -> Result<Vec<String>, String> {
    let start: PathBuf = projects::absolute(&folder)?;
    let Some(files) = app.dialog().file().set_directory(start).blocking_pick_files() else { return Ok(vec![]) };
    files.into_iter().map(|f| Ok(f.into_path().map_err(|e| e.to_string())?.to_string_lossy().into_owned())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_folder_with_only_the_flow_has_nothing_to_read() {
        let folder = std::env::temp_dir().join(format!("sam-studio-info-{}", std::process::id()));
        std::fs::create_dir_all(folder.join("src")).unwrap();
        for name in ["main.sb", "flow.json", ".env.example"] {
            std::fs::write(folder.join(name), "x").unwrap();
        }
        assert_eq!(info(&folder).files, 0);
        std::fs::write(folder.join("src/page.tsx"), "x").unwrap();
        assert_eq!(info(&folder).files, 1);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
