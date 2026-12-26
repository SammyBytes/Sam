//! A `.sb` of the person's own, opened as it is. Studio writes over it only what was edited, and never over a
//! change made outside since it was read.

use std::path::{Path, PathBuf};

use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::projects::replace;

/// First line of a drawing that only keeps where the cards of someone's `.sb` were put.
const POSITIONS: &str = "// Where Sam Studio puts the cards of the .sb next to it. Only positions: the program is that file.\n";
const BIG: u64 = 1024 * 1024;

/// The file, if the path is a full one to a `.sb` that is not a drawing.
pub(crate) fn source(path: &str) -> Result<PathBuf, String> {
    let file = PathBuf::from(path);
    let name = file.file_name().and_then(|n| n.to_str()).unwrap_or_default();
    if !file.is_absolute() || !name.ends_with(".sb") || name.ends_with(".ui.sb") {
        return Err("That is not a .sb program.".to_owned());
    }
    match std::fs::metadata(&file) {
        Ok(m) if m.is_file() && m.len() <= BIG => Ok(file),
        Ok(_) => Err(format!("{path} is not a program Studio can open.")),
        Err(_) => Err(format!("{path} is not there any more.")),
    }
}

fn read(file: &Path) -> Result<String, String> {
    std::fs::read_to_string(file).map_err(|e| format!("Could not read {}: {e}", file.display()))
}

#[tauri::command]
pub async fn pick_source(app: AppHandle) -> Result<Option<String>, String> {
    let Some(file) = app.dialog().file().add_filter("Sam", &["sb"]).blocking_pick_file() else { return Ok(None) };
    Ok(Some(file.into_path().map_err(|e| e.to_string())?.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn read_source(path: String) -> Result<String, String> {
    read(&source(&path)?)
}

/// Writes `text` only if the file still says `expected`: `false` when someone else changed it first.
fn write(file: &Path, expected: &str, text: &str) -> Result<bool, String> {
    if read(file)? != expected {
        return Ok(false);
    }
    replace(file, text)?;
    Ok(true)
}

#[tauri::command]
pub fn write_source(path: String, expected: String, text: String) -> Result<bool, String> {
    write(&source(&path)?, &expected, &text)
}

fn drawing_of(file: &Path) -> PathBuf {
    file.with_extension("ui.sb")
}

#[tauri::command]
pub fn read_positions(path: String) -> Result<Option<String>, String> {
    let drawing = drawing_of(&source(&path)?);
    if drawing.is_file() { read(&drawing).map(Some) } else { Ok(None) }
}

/// Saves where the cards are. A drawing that is more than positions, such as a Studio project's, is left alone.
fn keep_positions(file: &Path, drawing: &str) -> Result<(), String> {
    let target = drawing_of(file);
    if target.exists() && !read(&target)?.starts_with(POSITIONS) {
        return Err(format!("{} is already a drawing of its own; it was not replaced.", target.display()));
    }
    replace(&target, &format!("{POSITIONS}{drawing}"))
}

#[tauri::command]
pub fn write_positions(path: String, drawing: String) -> Result<(), String> {
    keep_positions(&source(&path)?, &drawing)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_change_made_outside_is_never_written_over_and_only_positions_are_replaced() {
        let folder = std::env::temp_dir().join(format!("sam-source-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let file = folder.join("a.sb");
        std::fs::write(&file, "one").unwrap();
        assert!(source(file.to_str().unwrap()).is_ok());
        assert!(source("a.sb").is_err());
        assert!(!write(&file, "other", "two").unwrap());
        assert_eq!(read(&file).unwrap(), "one");
        assert!(write(&file, "one", "two").unwrap());
        keep_positions(&file, "ui").unwrap();
        keep_positions(&file, "ui 2").unwrap();
        std::fs::write(folder.join("a.ui.sb"), "a drawing of Studio's").unwrap();
        assert!(keep_positions(&file, "ui 3").is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
