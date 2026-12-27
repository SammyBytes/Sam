//! Writes the lock file of a flow's MCP servers. The keys go from the keychain to `sam`'s environment without passing through the window.

use std::collections::HashMap;

use tauri::AppHandle;
use tauri_plugin_shell::ShellExt;

use crate::{detect, keys, projects};

/// Each key fills the variable of its own name. Only MCP tokens: no other saved key can reach a server.
fn wanted(names: Vec<String>) -> Result<HashMap<String, String>, String> {
    if names.iter().any(|name| !name.starts_with("STUDIO_MCP_")) {
        return Err("That is not the key of an MCP server.".to_owned());
    }
    Ok(names.into_iter().map(|name| (name.clone(), name)).collect())
}

/// Saves the flow, then `sam mcp sync main.sb` in the project's folder.
#[tauri::command]
pub async fn sync_mcp(app: AppHandle, folder: String, name: String, flow: String, sb: String, keys: Vec<String>) -> Result<String, String> {
    let wanted = wanted(keys)?;
    projects::save_project_flow(folder.clone(), name.clone(), flow, Some(sb), false)?;
    let file = projects::sb_of(&name)?;
    let env = tauri::async_runtime::spawn_blocking(move || keys::environment(&wanted)).await.map_err(|e| e.to_string())??;

    let mut command = app.shell().sidecar("sam").map_err(|e| e.to_string())?.current_dir(&folder).args(["mcp", "sync", &file]);
    // an app opened from the desktop may not see the server's program
    if let Ok(path) = std::env::join_paths(detect::folders()) {
        command = command.env("PATH", path);
    }
    let output = command.envs(env).output().await.map_err(|e| e.to_string())?;
    let text = |bytes: &[u8]| String::from_utf8_lossy(bytes).trim().to_owned();
    if output.status.success() {
        return Ok(text(&output.stdout));
    }
    let error = text(&output.stderr);
    Err(if error.is_empty() { text(&output.stdout) } else { error })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_mcp_keys_are_read() {
        assert_eq!(wanted(vec!["STUDIO_MCP_HUB".to_owned()]).unwrap()["STUDIO_MCP_HUB"], "STUDIO_MCP_HUB");
        assert!(wanted(vec!["OPENAI_API_KEY".to_owned()]).is_err());
    }
}
