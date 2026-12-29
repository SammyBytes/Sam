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

/// Where a file the person asked to keep ended up.
#[derive(Serialize, Debug)]
pub struct Saved {
    path: String,
    folder: String,
}

/// The window says what and suggests a name; only the person, in the system's dialog, says where.
#[tauri::command]
pub async fn save_text(app: AppHandle, name: String, content: String) -> Result<Option<Saved>, String> {
    let name = Path::new(&name).file_name().and_then(|n| n.to_str()).unwrap_or("sam.txt").to_owned();
    let Some(chosen) = app.dialog().file().set_file_name(name).blocking_save_file() else { return Ok(None) };
    let path = chosen.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map_err(|e| format!("{}: {e}", path.display()))?;
    let folder = path.parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    Ok(Some(Saved { path: path.to_string_lossy().into_owned(), folder }))
}

/// What a person attached: the folder to work in, if they dropped one, and the files as seen from it.
#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Attached {
    folder: Option<String>,
    files: Vec<String>,
    /// Those that were outside the folder and were copied into its `adjuntos/`.
    copied: Vec<String>,
}

/// A photo or a document, not a video or a disk image.
const BIGGEST: u64 = 20 * 1024 * 1024;

fn slashed(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

/// Copies a file from elsewhere into `adjuntos/`, never over one that is there.
fn bring(folder: &Path, file: &Path) -> Result<String, String> {
    let meta = std::fs::metadata(file).map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.len() > BIGGEST {
        return Err(format!("{} is too big to attach.", file.display()));
    }
    let name = file.file_name().and_then(|n| n.to_str()).ok_or("That file has no name Studio can read.")?;
    let (stem, dot) = name.rsplit_once('.').filter(|(stem, _)| !stem.is_empty()).map_or((name, String::new()), |(s, e)| (s, format!(".{e}")));
    let into = folder.join("adjuntos");
    std::fs::create_dir_all(&into).map_err(|e| e.to_string())?;
    let wanted = std::fs::read(file).map_err(|e| e.to_string())?;
    for n in 1..100 {
        let name = if n == 1 { name.to_owned() } else { format!("{stem}-{n}{dot}") };
        let target = into.join(&name);
        match std::fs::read(&target) {
            Ok(there) if there == wanted => {}
            Ok(_) => continue,
            Err(_) => std::fs::write(&target, &wanted).map_err(|e| e.to_string())?,
        }
        return Ok(format!("adjuntos/{name}"));
    }
    Err("There are too many files with that name in adjuntos/.".to_owned())
}

fn attached(mut folder: PathBuf, paths: Vec<PathBuf>) -> Result<Attached, String> {
    let (folders, files): (Vec<_>, Vec<_>) = paths.into_iter().partition(|p| p.is_dir());
    let mut found = Attached::default();
    if let Some(chosen) = folders.into_iter().next_back() {
        found.folder = Some(chosen.to_string_lossy().into_owned());
        folder = chosen;
    }
    let real = folder.canonicalize().map_err(|e| e.to_string())?;
    for file in files {
        let whole = file.canonicalize().map_err(|e| e.to_string())?;
        match whole.strip_prefix(&real) {
            Ok(inside) => found.files.push(slashed(inside)),
            Err(_) => {
                let copy = bring(&folder, &whole)?;
                found.copied.push(copy.clone());
                found.files.push(copy);
            }
        }
    }
    Ok(found)
}

#[tauri::command]
pub async fn attach(folder: String, paths: Vec<String>) -> Result<Attached, String> {
    let folder = projects::absolute(&folder)?;
    let paths = paths.iter().map(|p| projects::absolute(p)).collect::<Result<Vec<_>, _>>()?;
    tauri::async_runtime::spawn_blocking(move || attached(folder, paths)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_from_elsewhere_is_copied_in_and_a_folder_becomes_the_one_to_work_in() {
        let base = std::env::temp_dir().join(format!("sam-studio-attach-{}", std::process::id()));
        let (work, other) = (base.join("work"), base.join("other"));
        std::fs::create_dir_all(&work).unwrap();
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(work.join("a.txt"), "a").unwrap();
        std::fs::write(other.join("b.txt"), "b").unwrap();

        let got = attached(work.clone(), vec![work.join("a.txt"), other.join("b.txt")]).unwrap();
        assert_eq!(got.files, ["a.txt", "adjuntos/b.txt"]);
        assert_eq!(got.copied, ["adjuntos/b.txt"]);
        std::fs::write(other.join("b.txt"), "changed").unwrap();
        assert_eq!(attached(work.clone(), vec![other.join("b.txt")]).unwrap().files, ["adjuntos/b-2.txt"]);

        let folder = attached(work, vec![other.clone(), other.join("b.txt")]).unwrap();
        assert_eq!(folder.folder, Some(other.to_string_lossy().into_owned()));
        assert_eq!(folder.files, ["b.txt"]);
        std::fs::remove_dir_all(base).unwrap();
    }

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
