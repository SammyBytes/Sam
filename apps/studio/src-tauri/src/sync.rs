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

/// Only Studio writes it, and only while it asks.
const PROBE: &str = ".studio-mcp.sb";

/// Runs `sam mcp tools` or `sam mcp sync` on the servers alone, so a flow that is not finished can still connect.
/// A sync leaves the lock file under the name the flow's own file will have.
#[tauri::command]
pub async fn mcp_run(app: AppHandle, folder: String, name: String, action: String, sb: String, keys: Vec<String>) -> Result<String, String> {
    let verb = match action.as_str() {
        "tools" => "tools",
        "sync" => "sync",
        _ => return Err("That is not something to ask a server.".to_owned()),
    };
    let wanted = wanted(keys)?;
    let folder = projects::absolute(&folder)?;
    let lock = projects::sb_of(&name)?.trim_end_matches(".sb").to_owned() + ".mcp.lock.json";
    let probe = folder.join(PROBE);
    std::fs::write(&probe, sb).map_err(|e| e.to_string())?;
    let env = tauri::async_runtime::spawn_blocking(move || keys::environment(&wanted)).await.map_err(|e| e.to_string())??;

    let mut command = app.shell().sidecar("sam").map_err(|e| e.to_string())?.current_dir(&folder).args(["mcp", verb, PROBE]);
    // an app opened from the desktop may not see the server's program
    if let Ok(path) = std::env::join_paths(detect::folders()) {
        command = command.env("PATH", path);
    }
    let output = command.envs(env).output().await;
    let _ = std::fs::remove_file(&probe);
    let output = output.map_err(|e| e.to_string())?;
    let text = |bytes: &[u8]| String::from_utf8_lossy(bytes).trim().to_owned();
    if !output.status.success() {
        let error = text(&output.stderr);
        return Err(if error.is_empty() { text(&output.stdout) } else { error });
    }
    if verb == "sync" {
        std::fs::rename(folder.join(".studio-mcp.mcp.lock.json"), folder.join(lock)).map_err(|e| e.to_string())?;
    }
    Ok(text(&output.stdout))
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
