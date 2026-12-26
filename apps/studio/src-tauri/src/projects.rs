//! A project is a folder with a flow in it. These commands are all the menu can do with folders.

use serde::Serialize;
use std::path::{Path, PathBuf};

/// The files of a project. Nothing else in a folder is read or written.
const FLOW: &str = "main.ui.sb";
/// Where drawings were kept before `.ui.sb`: still read, and set aside on the first save.
const OLD_FLOW: &str = "flow.json";
const OTHERS: &str = "flows";
const MOST_RUNS_KEPT: usize = 50;
const SB: &str = "main.sb";
/// First line of every `main.sb` Studio writes: a file without it was written by someone, and is kept.
const OURS: &str = "// Written by Sam Studio from main.ui.sb: changes made here are lost.\n";
const OURS_BEFORE: &str = "// Written by Sam Studio from flow.json: changes made here are lost.\n";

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
    // the file `sam init` just made is ours to replace
    let starter = target.join(SB);
    if let Ok(text) = std::fs::read_to_string(&starter) {
        replace(&starter, &format!("{OURS}{text}"))?;
    }
    Ok(target.to_string_lossy().into_owned())
}

fn project(path: &str) -> Result<PathBuf, String> {
    let mut folder = absolute(path)?;
    if folder.is_file() {
        folder = crate::source::source(path)?.parent().map(Path::to_path_buf).unwrap_or_default();
    }
    if folder.is_dir() { Ok(folder) } else { Err(format!("{path} is not there any more.")) }
}

/// Writes a file all or nothing: a crash leaves the old one, never half of the new one.
pub(crate) fn replace(file: &Path, text: &str) -> Result<(), String> {
    let temp = file.with_extension("studio-save");
    let failed = |e: std::io::Error| format!("Could not save {}: {e}", file.display());
    std::fs::write(&temp, text).map_err(failed)?;
    std::fs::rename(&temp, file).map_err(|e| {
        let _ = std::fs::remove_file(&temp);
        failed(e)
    })
}

/// Copies `file` next to itself as `.bak`, `.bak2`…, never over an earlier copy. Returns the copy's name.
fn set_aside(file: &Path) -> Result<String, String> {
    let name = file.file_name().unwrap_or_default().to_string_lossy();
    let copy = (1..)
        .map(|n| file.with_file_name(if n == 1 { format!("{name}.bak") } else { format!("{name}.bak{n}") }))
        .find(|copy| !copy.exists())
        .ok_or("No free name for a copy.")?;
    std::fs::copy(file, &copy).map_err(|e| format!("Could not keep a copy of {}: {e}", file.display()))?;
    Ok(copy.file_name().unwrap_or_default().to_string_lossy().into_owned())
}

/// A flow's drawing and `.sb`, relative to the project. The first flow has no name of its own and sits at the root.
fn files_of(name: &str) -> Result<(String, String), String> {
    if name.is_empty() {
        Ok((FLOW.to_owned(), SB.to_owned()))
    } else if plain_name(name) && !name.ends_with(".ui") {
        // a flow called `x.ui` would be written over the drawing of `x`
        Ok((format!("{OTHERS}/{name}.ui.sb"), format!("{OTHERS}/{name}.sb")))
    } else {
        Err("Use letters, numbers, dots, dashes and underscores only.".to_owned())
    }
}

/// The `.sb` that runs a flow.
pub(crate) fn sb_of(name: &str) -> Result<String, String> {
    Ok(files_of(name)?.1)
}

/// The JSON drawing a flow may still have.
fn old_drawing(name: &str) -> String {
    if name.is_empty() { OLD_FLOW.to_owned() } else { format!("{OTHERS}/{name}.json") }
}

/// Saves the drawing, and the `.sb` when there is a complete one. Returns the copies it had to make first.
fn save(folder: &Path, name: &str, flow: &str, sb: Option<&str>, keep_flow: bool) -> Result<Vec<String>, String> {
    let (drawing_name, sb_name) = files_of(name)?;
    let mut copies = vec![];
    let drawing = folder.join(&drawing_name);
    if let Some(parent) = drawing.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    }
    if keep_flow && drawing.is_file() {
        copies.push(set_aside(&drawing)?);
    }
    replace(&drawing, flow)?;
    let old = folder.join(old_drawing(name));
    if old.is_file() {
        copies.push(set_aside(&old)?);
        std::fs::remove_file(&old).map_err(|e| format!("Could not remove {}: {e}", old.display()))?;
    }
    if let Some(sb) = sb {
        let file = folder.join(&sb_name);
        if file.is_file() && !std::fs::read_to_string(&file).is_ok_and(|old| old.starts_with(OURS) || old.starts_with(OURS_BEFORE)) {
            copies.push(set_aside(&file)?);
        }
        replace(&file, &format!("{OURS}{sb}"))?;
    }
    Ok(copies)
}

/// A flow's drawing, or `None` when it has none yet.
#[tauri::command]
pub fn read_project_flow(folder: String, name: String) -> Result<Option<String>, String> {
    let folder = project(&folder)?;
    let mut file = folder.join(files_of(&name)?.0);
    if !file.is_file() {
        file = folder.join(old_drawing(&name));
    }
    if !file.is_file() {
        return Ok(None);
    }
    std::fs::read_to_string(&file).map(Some).map_err(|e| format!("Could not read {}: {e}", file.display()))
}

#[tauri::command]
pub fn save_project_flow(folder: String, name: String, flow: String, sb: Option<String>, keep_flow: bool) -> Result<Vec<String>, String> {
    save(&project(&folder)?, &name, &flow, sb.as_deref(), keep_flow)
}

/// One flow of a project: the name of its files and the drawing, which holds the title to show.
#[derive(Serialize)]
pub struct Drawn {
    name: String,
    flow: String,
}

/// The drawings in `flows/`: the window shows the ones that are Studio's and leaves the rest alone.
fn others(folder: &Path) -> Vec<Drawn> {
    let Ok(entries) = std::fs::read_dir(folder.join(OTHERS)) else { return vec![] };
    let mut found: Vec<Drawn> = entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            let file = path.file_name()?.to_str()?;
            let name = file.strip_suffix(".ui.sb").or_else(|| file.strip_suffix(".json"))?.to_owned();
            // the JSON of a flow that already has its `.ui.sb` is left over
            if !plain_name(&name) || name.ends_with(".ui") || (file.ends_with(".json") && folder.join(OTHERS).join(format!("{name}.ui.sb")).is_file()) {
                return None;
            }
            let flow = std::fs::read_to_string(&path).ok()?;
            Some(Drawn { name, flow })
        })
        .collect();
    found.sort_by(|a, b| a.name.cmp(&b.name));
    found
}

#[tauri::command]
pub fn list_flows(folder: String) -> Result<Vec<Drawn>, String> {
    Ok(others(&project(&folder)?))
}

/// Takes a flow out of the project. Its files are renamed, not deleted.
fn remove(folder: &Path, name: &str) -> Result<(), String> {
    if name.is_empty() {
        return Err("The first flow of a project cannot be removed.".to_owned());
    }
    let (drawing, sb) = files_of(name)?;
    for file in [drawing, old_drawing(name), sb] {
        let file = folder.join(file);
        if file.is_file() {
            set_aside(&file)?;
            std::fs::remove_file(&file).map_err(|e| format!("Could not remove {}: {e}", file.display()))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn remove_flow(folder: String, name: String) -> Result<(), String> {
    remove(&project(&folder)?, &name)
}

fn history_of(folder: &str, name: String) -> String {
    match crate::source::source(folder) {
        Ok(file) => file.file_stem().map(|s| s.to_string_lossy().replace(|c: char| !c.is_ascii_alphanumeric() && c != '-', "_")).unwrap_or(name),
        Err(_) => name,
    }
}

/// Where a flow's past runs are kept: inside the project, and ignored by git on its own.
fn runs_of(folder: &Path, name: &str) -> Result<PathBuf, String> {
    files_of(name)?;
    Ok(folder.join(".sam-studio/runs").join(if name.is_empty() { "main" } else { name }))
}

fn keep_run(folder: &Path, name: &str, at: u64, record: &str) -> Result<(), String> {
    let runs = runs_of(folder, name)?;
    std::fs::create_dir_all(&runs).map_err(|e| format!("Could not create {}: {e}", runs.display()))?;
    let ignore = folder.join(".sam-studio/.gitignore");
    if !ignore.exists() {
        replace(&ignore, "*\n")?;
    }
    replace(&runs.join(format!("{at:020}.json")), record)?;
    for old in saved_runs(&runs).into_iter().skip(MOST_RUNS_KEPT) {
        let _ = std::fs::remove_file(old);
    }
    Ok(())
}

/// The run files, newest first: their names are the time they ended.
fn saved_runs(runs: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(runs) else { return vec![] };
    let mut files: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "json")).collect();
    files.sort();
    files.reverse();
    files
}

#[tauri::command]
pub fn save_run(folder: String, name: String, at: u64, record: String) -> Result<(), String> {
    keep_run(&project(&folder)?, &history_of(&folder, name), at, &record)
}

#[tauri::command]
pub fn list_runs(folder: String, name: String) -> Result<Vec<String>, String> {
    Ok(saved_runs(&runs_of(&project(&folder)?, &history_of(&folder, name))?).iter().filter_map(|file| std::fs::read_to_string(file).ok()).collect())
}

#[tauri::command]
pub fn folders_exist(paths: Vec<String>) -> Vec<bool> {
    paths.iter().map(|path| Path::new(path).is_dir() || crate::source::source(path).is_ok()).collect()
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
    fn a_file_written_by_hand_is_copied_before_it_is_replaced() {
        let folder = std::env::temp_dir().join(format!("sam-studio-save-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join(SB), "flow Mine() {}").unwrap();

        assert_eq!(save(&folder, "", "{}", Some("flow A() {}"), false).unwrap(), ["main.sb.bak"]);
        assert_eq!(std::fs::read_to_string(folder.join("main.sb.bak")).unwrap(), "flow Mine() {}");
        // what Studio wrote is replaced without more copies, and left alone when the flow is not complete
        assert!(save(&folder, "", "{}", Some("flow B() {}"), false).unwrap().is_empty());
        save(&folder, "", "{}", None, false).unwrap();
        assert_eq!(std::fs::read_to_string(folder.join(SB)).unwrap(), format!("{OURS}flow B() {{}}"));
        // a drawing that could not be read is kept too
        assert_eq!(save(&folder, "", "{}", None, true).unwrap(), ["main.ui.sb.bak"]);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_json_drawing_is_set_aside_once_the_new_one_is_written() {
        let folder = std::env::temp_dir().join(format!("sam-studio-move-{}", std::process::id()));
        std::fs::create_dir_all(folder.join(OTHERS)).unwrap();
        std::fs::write(folder.join(OLD_FLOW), "{}").unwrap();
        std::fs::write(folder.join(SB), format!("{OURS_BEFORE}flow A() {{}}")).unwrap();
        assert_eq!(save(&folder, "", "ui \"a\" {}", Some("flow A() {}"), false).unwrap(), ["flow.json.bak"]);
        assert!(folder.join(FLOW).is_file() && !folder.join(OLD_FLOW).exists());
        // only the new drawing of a flow is listed, and no flow may be named after another's drawing
        std::fs::write(folder.join("flows/x.json"), "{}").unwrap();
        std::fs::write(folder.join("flows/x.ui.sb"), "ui \"x\" {}").unwrap();
        assert_eq!(others(&folder).iter().map(|d| d.flow.clone()).collect::<Vec<_>>(), ["ui \"x\" {}"]);
        assert!(files_of("x.ui").is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_name_is_never_a_path() {
        assert!(plain_name("release-notes_2.0"));
        for bad in ["", ".hidden", "a/b", "a\\b", "..", "with space"] {
            assert!(!plain_name(bad), "{bad}");
        }
    }

    #[test]
    fn a_project_holds_several_flows_and_remembers_their_runs() {
        let folder = std::env::temp_dir().join(format!("sam-studio-flows-{}", std::process::id()));
        std::fs::create_dir_all(folder.join(OTHERS)).unwrap();
        std::fs::write(folder.join("flows/notes.json"), "{\"mine\":1}").unwrap();
        let drawing = r#"{"steps":{"start":{}},"links":[]}"#;
        save(&folder, "review", drawing, Some("flow A() {}"), false).unwrap();
        assert!(folder.join("flows/review.sb").is_file() && !folder.join(FLOW).exists());
        assert_eq!(others(&folder).iter().map(|d| d.name.clone()).collect::<Vec<_>>(), ["notes", "review"]);
        assert!(save(&folder, "../x", drawing, None, false).is_err());

        for at in 0..(MOST_RUNS_KEPT as u64 + 3) {
            keep_run(&folder, "review", at, &at.to_string()).unwrap();
        }
        let kept = saved_runs(&runs_of(&folder, "review").unwrap());
        assert_eq!(kept.len(), MOST_RUNS_KEPT);
        assert_eq!(std::fs::read_to_string(&kept[0]).unwrap(), (MOST_RUNS_KEPT + 2).to_string());
        assert_eq!(std::fs::read_to_string(folder.join(".sam-studio/.gitignore")).unwrap(), "*\n");

        remove(&folder, "review").unwrap();
        assert!(others(&folder).len() == 1 && folder.join("flows/review.ui.sb.bak").is_file());
        assert!(remove(&folder, "").is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
