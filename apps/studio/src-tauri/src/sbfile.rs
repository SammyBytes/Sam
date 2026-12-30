//! A `.sb` someone wrote: pick it, read it, have `sam` say its structure, and save what a person changed in it.

use std::path::{Path, PathBuf};

use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::projects;

/// A flow written by hand is a few hundred kilobytes at the very most.
const BIGGEST: u64 = 1024 * 1024;

/// Only a `.sb` file is read, so the window cannot ask for anything else on the computer.
pub(crate) fn flow_file(path: &str) -> Result<PathBuf, String> {
    let path = projects::absolute(path)?;
    if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("sb")) {
        return Err("That is not a .sb file.".to_owned());
    }
    let meta = std::fs::metadata(&path).map_err(|e| format!("Could not read {}: {e}", path.display()))?;
    if !meta.is_file() || meta.len() > BIGGEST {
        return Err(format!("{} is too big to be a flow.", path.display()));
    }
    Ok(path)
}

fn read(path: &Path) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|e| format!("Could not read {}: {e}", path.display()))
}

#[tauri::command]
pub async fn pick_sb(app: AppHandle) -> Result<Option<String>, String> {
    let Some(file) = app.dialog().file().add_filter("Sam", &["sb"]).blocking_pick_file() else { return Ok(None) };
    Ok(Some(file.into_path().map_err(|e| e.to_string())?.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn read_sb(path: String) -> Result<String, String> {
    read(&flow_file(&path)?)
}

/// `sam ast` only parses: no agent, check or call of the file is run.
#[tauri::command]
pub async fn parse_sb(app: AppHandle, path: String) -> Result<String, String> {
    let file = flow_file(&path)?;
    let printed = crate::sam(&app, &["ast", &file.to_string_lossy()]).await?;
    if printed.ok { Ok(printed.stdout) } else { Err(if printed.stderr.is_empty() { printed.stdout } else { printed.stderr }) }
}

/// Writes a change a person made. Refused when the file is no longer what they were looking at, or when `sam check`
/// does not accept the result: it is tried beside the file first, where what it refers to can be found.
#[tauri::command]
pub async fn save_sb(app: AppHandle, path: String, before: String, after: String) -> Result<(), String> {
    let file = flow_file(&path)?;
    unchanged(&file, &before)?;
    if after.len() as u64 > BIGGEST {
        return Err("That is too big to be a flow.".to_owned());
    }
    let name = file.file_name().ok_or("That is not a file.")?.to_string_lossy();
    let draft = file.with_file_name(format!(".studio-draft-{}-{name}", std::process::id()));
    std::fs::write(&draft, &after).map_err(|e| format!("Could not write beside {}: {e}", file.display()))?;
    let checked = crate::sam(&app, &["check", &draft.to_string_lossy()]).await;
    let saved = match checked {
        Ok(printed) if printed.ok => unchanged(&file, &before).and_then(|()| replace(&file, &draft)),
        Ok(printed) => Err(format!("{}\n{}", printed.stdout, printed.stderr).trim().replace(&*draft.to_string_lossy(), &name)),
        Err(e) => Err(e),
    };
    let _ = std::fs::remove_file(&draft);
    saved
}

fn unchanged(file: &Path, before: &str) -> Result<(), String> {
    if read(file)? == before { Ok(()) } else { Err("The file changed on disk. Look at it again before saving.".to_owned()) }
}

/// The draft takes the file's place in one move, with the file's permissions.
fn replace(file: &Path, draft: &Path) -> Result<(), String> {
    let kept = std::fs::metadata(file).map(|m| m.permissions());
    kept.and_then(|p| std::fs::set_permissions(draft, p))
        .and_then(|()| std::fs::rename(draft, file))
        .map_err(|e| format!("Could not save {}: {e}", file.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_flow_file_is_read() {
        let base = std::env::temp_dir().join(format!("sam-studio-sb-{}", std::process::id()));
        std::fs::create_dir_all(&base).unwrap();
        std::fs::write(base.join("a.sb"), "flow main() {}").unwrap();
        std::fs::write(base.join("a.txt"), "secret").unwrap();

        assert_eq!(read_sb(base.join("a.sb").to_string_lossy().into_owned()).unwrap(), "flow main() {}");
        assert!(read_sb(base.join("a.txt").to_string_lossy().into_owned()).is_err());
        assert!(read_sb("a.sb".to_owned()).is_err());
        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn a_change_is_only_written_over_what_was_looked_at() {
        let base = std::env::temp_dir().join(format!("sam-studio-save-{}", std::process::id()));
        std::fs::create_dir_all(&base).unwrap();
        let (file, draft) = (base.join("a.sb"), base.join(".draft-a.sb"));
        std::fs::write(&file, "old").unwrap();

        assert!(unchanged(&file, "older").is_err());
        std::fs::write(&draft, "new").unwrap();
        replace(&file, &draft).unwrap();
        assert_eq!(read(&file).unwrap(), "new");
        assert!(!draft.exists());
        std::fs::remove_dir_all(base).unwrap();
    }
}
