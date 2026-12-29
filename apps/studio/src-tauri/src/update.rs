//! Updates from inside the app. The list of versions is a file on the website, and only an installer signed with the
//! key whose public half is in `tauri.conf.json` is ever installed.

use tauri::AppHandle;
use tauri_plugin_updater::UpdaterExt;

async fn newer(app: &AppHandle) -> Result<Option<tauri_plugin_updater::Update>, String> {
    let updater = app.updater_builder().timeout(std::time::Duration::from_secs(600)).build().map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| e.to_string())
}

/// The version there is to move to, if any.
#[tauri::command]
pub(crate) async fn check_update(app: AppHandle) -> Result<Option<String>, String> {
    Ok(newer(&app).await?.map(|update| update.version))
}

/// Downloads it, checks its signature, installs it and opens the app again.
#[tauri::command]
pub(crate) async fn install_update(app: AppHandle) -> Result<(), String> {
    let Some(update) = newer(&app).await? else { return Ok(()) };
    update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    app.restart()
}
