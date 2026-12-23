//! An agent that changes files works in a throwaway copy of the project (a git worktree on a `sam/agent-…`
//! branch). These commands show those copies and bring their changes home, or throw them away.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::Serialize;
use tauri::AppHandle;

/// One agent's copy, or the one a whole run shares.
const BRANCHES: [&str; 2] = ["refs/heads/sam/agent-", "refs/heads/sam/run-"];
/// `sam` commits what the person had not committed under this subject: the copy's changes start there.
const CARRIED: &str = "sam: starting point";
/// Where the steps of a loop leave each other notes (`NOTES` in the editor): theirs, not the project's.
const NOTES: &str = "PENDIENTE.md";

/// The notes are left out unless the project already had a file of that name.
fn only_notes(folder: &Path, base: &str, path: &str) -> bool {
    path == NOTES && git(folder, &["cat-file", "-e", &format!("{base}:{NOTES}")]).is_err()
}
/// The most of one file's diff the window is given.
const MOST_DIFF: usize = 200_000;

#[derive(Serialize, Debug, PartialEq)]
pub struct File {
    path: String,
    /// `A` added, `M` modified, `D` deleted.
    status: char,
    added: usize,
    removed: usize,
}

/// One agent's copy: the branch it works on, where it started and what it has done so far.
#[derive(Serialize)]
pub struct Change {
    path: String,
    branch: String,
    /// The commit the branch left from, short.
    base: String,
    commits: Vec<String>,
    files: Vec<File>,
    /// Who committed which files on the run's shared copy, oldest first.
    steps: Vec<Step>,
    /// Changed and not committed yet: the agent working now.
    pending: Vec<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Step {
    agent: String,
    files: Vec<String>,
}

fn git_bytes(folder: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    let output = Command::new("git").arg("-C").arg(folder).args(args).stdin(Stdio::null()).output().map_err(|e| format!("Git is needed and did not start: {e}"))?;
    if output.status.success() { Ok(output.stdout) } else { Err(String::from_utf8_lossy(&output.stderr).trim().to_owned()) }
}

fn git(folder: &Path, args: &[&str]) -> Result<String, String> {
    Ok(String::from_utf8_lossy(&git_bytes(folder, args)?).trim_end().to_owned())
}

fn project(folder: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(folder);
    if path.is_absolute() && path.is_dir() { Ok(path) } else { Err(format!("{folder} is not there any more.")) }
}

fn has_history(folder: &Path) -> bool {
    git(folder, &["rev-parse", "--verify", "-q", "HEAD"]).is_ok()
}

/// The agents' copies of this project, as git lists them.
fn worktrees(folder: &Path) -> Result<Vec<(PathBuf, String)>, String> {
    let list = git(folder, &["worktree", "list", "--porcelain"])?;
    Ok(list
        .split("\n\n")
        .filter_map(|block| {
            let path = block.lines().find_map(|l| l.strip_prefix("worktree "))?;
            let branch = block.lines().find_map(|l| l.strip_prefix("branch "))?;
            BRANCHES.iter().any(|b| branch.starts_with(b)).then(|| (PathBuf::from(path), branch.trim_start_matches("refs/heads/").to_owned()))
        })
        .filter(|(path, _)| path.is_dir())
        .collect())
}

fn start_of(folder: &Path, branch: &str) -> Result<String, String> {
    let left = git(folder, &["merge-base", "HEAD", branch])?;
    let carried = git(folder, &["log", "--format=%H %s", &format!("{left}..{branch}")])?;
    Ok(carried.lines().find_map(|l| l.split_once(' ').filter(|(_, subject)| *subject == CARRIED).map(|(hash, _)| hash.to_owned())).unwrap_or(left))
}

fn steps_of(folder: &Path, base: &str, branch: &str) -> Result<Vec<Step>, String> {
    git(folder, &["log", "--reverse", "--format=%H %s", &format!("{base}..{branch}")])?
        .lines()
        .filter_map(|l| l.split_once(" sam: "))
        .map(|(hash, agent)| Ok(Step { agent: agent.to_owned(), files: git(folder, &["show", "--no-renames", "--name-only", "--format=", hash])?.lines().map(str::to_owned).collect() }))
        .collect()
}

fn untracked(copy: &Path) -> Result<Vec<String>, String> {
    Ok(git(copy, &["ls-files", "--others", "--exclude-standard"])?.lines().map(str::to_owned).collect())
}

/// What the copy holds against where it started. Only reads: the agent may still be working in it.
fn files_of(copy: &Path, base: &str) -> Result<Vec<File>, String> {
    let status = git(copy, &["diff", "--no-renames", "--name-status", base])?;
    let counts = git(copy, &["diff", "--no-renames", "--numstat", base])?;
    let count = |path: &str| {
        counts.lines().find_map(|line| {
            let mut parts = line.splitn(3, '\t');
            let (added, removed) = (parts.next()?, parts.next()?);
            // a binary file has `-` for both
            (parts.next()? == path).then(|| (added.parse().unwrap_or(0), removed.parse().unwrap_or(0)))
        })
    };
    let mut files: Vec<File> = status
        .lines()
        .filter_map(|line| {
            let (kind, path) = line.split_once('\t')?;
            let (added, removed) = count(path).unwrap_or((0, 0));
            Some(File { path: path.to_owned(), status: kind.chars().next()?, added, removed })
        })
        .collect();
    for path in untracked(copy)? {
        let added = std::fs::read_to_string(copy.join(&path)).map(|text| text.lines().count()).unwrap_or(0);
        files.push(File { path, status: 'A', added, removed: 0 });
    }
    files.retain(|f| !only_notes(copy, base, &f.path));
    files.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(files)
}

fn list(folder: &Path) -> Result<Vec<Change>, String> {
    worktrees(folder)?
        .into_iter()
        .map(|(copy, branch)| {
            let base = start_of(folder, &branch)?;
            let mut pending: Vec<String> = git(&copy, &["diff", "--no-renames", "--name-only", "HEAD"])?.lines().map(str::to_owned).collect();
            pending.extend(untracked(&copy)?);
            pending.retain(|f| !only_notes(&copy, &base, f));
            let mut steps = steps_of(folder, &base, &branch)?;
            for step in &mut steps {
                step.files.retain(|f| !only_notes(&copy, &base, f));
            }
            Ok(Change {
                files: files_of(&copy, &base)?,
                steps,
                pending,
                commits: git(folder, &["log", "--format=%s", &format!("{base}..{branch}")])?.lines().map(str::to_owned).collect(),
                base: base.chars().take(7).collect(),
                path: copy.to_string_lossy().into_owned(),
                branch,
            })
        })
        .collect()
}

/// The lines one file gained and lost. Only a file the copy itself reports can be asked for.
fn diff_of(folder: &Path, copy: &str, file: &str) -> Result<String, String> {
    let (path, branch) = find(folder, copy)?;
    let base = start_of(folder, &branch)?;
    if !files_of(&path, &base)?.iter().any(|f| f.path == file) {
        return Err("That file has no changes.".to_owned());
    }
    let mut text = if untracked(&path)?.iter().any(|f| f == file) {
        std::fs::read_to_string(path.join(file)).map(|t| t.lines().map(|l| format!("+{l}\n")).collect()).unwrap_or_else(|_| "(not text)".to_owned())
    } else {
        git(&path, &["diff", "--no-renames", &base, "--", file])?
    };
    if text.len() > MOST_DIFF {
        let cut = (0..=MOST_DIFF).rev().find(|i| text.is_char_boundary(*i)).unwrap_or(0);
        text.truncate(cut);
        text.push_str("\n…");
    }
    Ok(text)
}

/// Only a copy git itself lists can be applied or thrown away.
fn find(folder: &Path, copy: &str) -> Result<(PathBuf, String), String> {
    worktrees(folder)?.into_iter().find(|(path, _)| path == Path::new(copy)).ok_or_else(|| "That copy is no longer there.".to_owned())
}

/// Takes away the links to the installed dependencies first, so removing the copy cannot reach through one.
fn unlink(folder: &Path) {
    let Ok(entries) = std::fs::read_dir(folder) else { return };
    for entry in entries.flatten() {
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_symlink() {
            // a Windows junction goes with remove_dir, every other link with remove_file
            let _ = std::fs::remove_file(entry.path()).or_else(|_| std::fs::remove_dir(entry.path()));
        } else if kind.is_dir() {
            unlink(&entry.path());
        }
    }
}

fn discard(folder: &Path, copy: &str) -> Result<(), String> {
    let (path, branch) = find(folder, copy)?;
    if branch.starts_with("sam/run-") {
        unlink(&path);
    }
    git(folder, &["worktree", "remove", "--force", &path.to_string_lossy()])?;
    git(folder, &["branch", "-D", &branch])?;
    Ok(())
}

/// Puts the copy's changes on the project's files. All or nothing: on a clash the copy stays.
fn apply(folder: &Path, copy: &str) -> Result<(), String> {
    let (path, branch) = find(folder, copy)?;
    git(&path, &["add", "-A"])?;
    let base = start_of(folder, &branch)?;
    let without = format!(":(exclude){NOTES}");
    let mut args = vec!["diff", "--cached", "--binary", &base, "--", "."];
    if only_notes(&path, &base, NOTES) {
        args.push(&without);
    }
    let patch = git_bytes(&path, &args)?;
    let top = git(folder, &["rev-parse", "--show-toplevel"])?;
    let mut child = Command::new("git").arg("-C").arg(&top).args(["apply", "--whitespace=nowarn", "-"]).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
    child.stdin.take().ok_or("No way to hand git the changes.")?.write_all(&patch).map_err(|e| e.to_string())?;
    let output = child.wait_with_output().map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(format!("Your files have changed since, so nothing was applied. {}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    discard(folder, copy)
}

async fn apart<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn project_has_history(folder: String) -> Result<bool, String> {
    apart(move || Ok(has_history(&project(&folder)?))).await
}

/// The copies `sam` made of a folder that git does not follow (`vcs { provider: directory }`): it keeps them, so it
/// is asked about them.
async fn folder_copies(app: &AppHandle, folder: &Path, action: &str, args: &[String]) -> Result<String, String> {
    let project = format!("--project={}", folder.to_string_lossy());
    let leave_out = format!("--leave-out={NOTES}");
    let mut all = vec!["copies", action, &project, &leave_out];
    all.extend(args.iter().map(String::as_str));
    let printed = crate::sam(app, &all).await?;
    if printed.ok { Ok(printed.stdout) } else { Err(printed.stderr) }
}

fn has_folder_copies(folder: &Path) -> bool {
    folder.join(".sam").join("copies").is_dir()
}

/// Whether the copy is one git lists; any other is for `sam` to know.
async fn of_git(folder: PathBuf, copy: String) -> Result<bool, String> {
    apart(move || Ok(has_history(&folder) && find(&folder, &copy).is_ok())).await
}

#[tauri::command]
pub async fn agent_changes(folder: String) -> Result<Vec<Change>, String> {
    let path = project(&folder)?;
    apart(move || if has_history(&path) { list(&path) } else { Ok(Vec::new()) }).await
}

/// The same for copies that are not git's, as the JSON `sam` prints: the window reads both together.
#[tauri::command]
pub async fn folder_changes(app: AppHandle, folder: String) -> Result<String, String> {
    let path = project(&folder)?;
    if !has_folder_copies(&path) {
        return Ok("[]".to_owned());
    }
    folder_copies(&app, &path, "list", &[]).await
}

#[tauri::command]
pub async fn change_diff(app: AppHandle, folder: String, copy: String, file: String) -> Result<String, String> {
    let path = project(&folder)?;
    if of_git(path.clone(), copy.clone()).await? {
        return apart(move || diff_of(&path, &copy, &file)).await;
    }
    folder_copies(&app, &path, "diff", &[format!("--copy={copy}"), format!("--file={file}")]).await
}

#[tauri::command]
pub async fn apply_changes(app: AppHandle, folder: String, copy: String) -> Result<(), String> {
    let path = project(&folder)?;
    if of_git(path.clone(), copy.clone()).await? {
        return apart(move || apply(&path, &copy)).await;
    }
    folder_copies(&app, &path, "apply", &[format!("--copy={copy}")]).await.map(drop)
}

#[tauri::command]
pub async fn discard_changes(app: AppHandle, folder: String, copy: String) -> Result<(), String> {
    let path = project(&folder)?;
    if of_git(path.clone(), copy.clone()).await? {
        return apart(move || discard(&path, &copy)).await;
    }
    folder_copies(&app, &path, "discard", &[format!("--copy={copy}")]).await.map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("sam-studio-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        folder.canonicalize().unwrap()
    }

    fn start_history(folder: &Path) -> Result<(), String> {
        std::fs::write(folder.join(".gitignore"), "node_modules/\n").unwrap();
        git(folder, &["init", "-q"])?;
        git(folder, &["add", "-A"])?;
        git(folder, &["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "start"])?;
        Ok(())
    }

    fn copy_of(folder: &Path, name: &str) -> PathBuf {
        let copy = scratch(name).join("copy");
        git(folder, &["worktree", "add", "-q", "-b", &format!("sam/agent-{name}"), &copy.to_string_lossy()]).unwrap();
        copy
    }

    #[test]
    fn an_agents_changes_are_listed_applied_and_cleared() {
        let folder = scratch("apply");
        std::fs::write(folder.join("a.txt"), "one\n").unwrap();
        start_history(&folder).unwrap();
        let copy = copy_of(&folder, "apply-copy");
        // the branch shows from the moment it exists, with nothing on it yet
        assert!(list(&folder).unwrap()[0].files.is_empty());
        std::fs::write(copy.join("a.txt"), "two\n").unwrap();
        std::fs::write(copy.join("new.txt"), "new\n").unwrap();
        let found = list(&folder).unwrap();
        let file = |path: &str, status, added, removed| File { path: path.to_owned(), status, added, removed };
        assert_eq!(found[0].files, [file("a.txt", 'M', 1, 1), file("new.txt", 'A', 1, 0)]);
        assert_eq!(found[0].branch, "sam/agent-apply-copy");
        assert!(diff_of(&folder, &found[0].path, "a.txt").unwrap().contains("-one\n+two"));
        assert_eq!(diff_of(&folder, &found[0].path, "new.txt").unwrap(), "+new\n");
        assert!(diff_of(&folder, &found[0].path, "../secret").is_err());
        // reading never stages: the agent's own index is left alone
        assert!(git(&copy, &["diff", "--cached", "--name-only"]).unwrap().is_empty());

        // a clash leaves both the project and the copy as they were
        std::fs::write(folder.join("a.txt"), "mine\n").unwrap();
        assert!(apply(&folder, &found[0].path).is_err());
        assert_eq!(std::fs::read_to_string(folder.join("a.txt")).unwrap(), "mine\n");
        assert!(!folder.join("new.txt").exists() && copy.exists());

        std::fs::write(folder.join("a.txt"), "one\n").unwrap();
        apply(&folder, &found[0].path).unwrap();
        assert_eq!(std::fs::read_to_string(folder.join("a.txt")).unwrap(), "two\n");
        assert_eq!(std::fs::read_to_string(folder.join("new.txt")).unwrap(), "new\n");
        assert!(!copy.exists() && list(&folder).unwrap().is_empty());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_runs_copy_is_read_step_by_step_from_what_the_person_had() {
        let folder = scratch("run");
        std::fs::write(folder.join("a.txt"), "one\n").unwrap();
        start_history(&folder).unwrap();
        let copy = scratch("run-copy").join("copy");
        git(&folder, &["worktree", "add", "-q", "-b", "sam/run-1-abc", &copy.to_string_lossy()]).unwrap();
        let commit = |subject: &str| {
            git(&copy, &["add", "-A"]).unwrap();
            git(&copy, &["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", subject]).unwrap();
        };
        // what the person had not committed, then one agent, then one still working
        std::fs::write(folder.join("a.txt"), "mine\n").unwrap();
        std::fs::write(copy.join("a.txt"), "mine\n").unwrap();
        commit(CARRIED);
        // as `sam` links the installed dependencies
        std::fs::create_dir_all(folder.join("node_modules/dep")).unwrap();
        std::fs::write(folder.join("node_modules/dep/index.js"), "x").unwrap();
        std::fs::create_dir_all(copy.join("node_modules")).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(folder.join("node_modules/dep"), copy.join("node_modules/dep")).unwrap();
        std::fs::write(copy.join("b.txt"), "b\n").unwrap();
        commit("sam: Writer");
        std::fs::write(copy.join("c.txt"), "c\n").unwrap();
        std::fs::write(copy.join(NOTES), "note\n").unwrap();

        let found = list(&folder).unwrap();
        assert_eq!(found[0].steps, [Step { agent: "Writer".into(), files: vec!["b.txt".into()] }]);
        assert_eq!(found[0].pending, ["c.txt"]);
        assert_eq!(found[0].files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), ["b.txt", "c.txt"]);
        apply(&folder, &found[0].path).unwrap();
        assert_eq!(std::fs::read_to_string(folder.join("a.txt")).unwrap(), "mine\n");
        assert!(folder.join("b.txt").exists() && folder.join("c.txt").exists() && !folder.join(NOTES).exists());
        assert!(!copy.exists() && folder.join("node_modules/dep/index.js").exists());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn only_a_listed_copy_can_be_thrown_away() {
        let folder = scratch("discard");
        start_history(&folder).unwrap();
        let copy = copy_of(&folder, "discard-copy");
        assert!(discard(&folder, &folder.to_string_lossy()).is_err());
        discard(&folder, &copy.to_string_lossy()).unwrap();
        assert!(!copy.exists() && folder.exists());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
