//! Updates from inside the app. The list of versions is a file on the website, and only an installer signed with the
//! key whose public half is in `tauri.conf.json` is ever installed.

use std::sync::Mutex;

use tauri::{utils::config::BundleType, AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// The version downloaded and checked, waiting to be installed.
#[derive(Default)]
pub(crate) struct Downloaded(Mutex<Option<(Update, Vec<u8>)>>);

/// Whether this copy may replace itself. One a package manager put there is that manager's to update, and a
/// development build is nobody's.
fn replaces_itself() -> bool {
    if cfg!(debug_assertions) {
        return false;
    }
    if !cfg!(target_os = "linux") {
        return true;
    }
    match tauri::utils::platform::bundle_type() {
        // an AppImage unpacked into a package has no file of its own to replace
        Some(BundleType::AppImage) => std::env::var_os("APPIMAGE").is_some(),
        // a package repackaged elsewhere (the AUR, say) is not in the records of the manager it was built for
        Some(BundleType::Deb) => owned_by("dpkg", "-S"),
        Some(BundleType::Rpm) => owned_by("rpm", "-qf"),
        _ => true,
    }
}

fn owned_by(manager: &str, ask: &str) -> bool {
    std::env::current_exe().is_ok_and(|exe| {
        std::process::Command::new(manager).arg(ask).arg(exe).output().is_ok_and(|out| out.status.success())
    })
}

async fn newer(app: &AppHandle) -> Result<Option<Update>, String> {
    if !replaces_itself() {
        return Ok(None);
    }
    let updater = app.updater_builder().timeout(std::time::Duration::from_secs(600)).build().map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| e.to_string())
}

/// The version there is to move to, if any.
#[tauri::command]
pub(crate) async fn check_update(app: AppHandle) -> Result<Option<String>, String> {
    Ok(newer(&app).await?.map(|update| update.version))
}

/// Downloads it and checks its signature. Nothing changes yet: runs may start while this goes on.
#[tauri::command]
pub(crate) async fn download_update(app: AppHandle, downloaded: State<'_, Downloaded>) -> Result<(), String> {
    let update = newer(&app).await?.ok_or("there is no newer version")?;
    let bytes = update.download(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    *downloaded.0.lock().map_err(|e| e.to_string())? = Some((update, bytes));
    Ok(())
}

/// Installs what was downloaded and opens the app again.
#[tauri::command]
pub(crate) fn install_update(app: AppHandle, downloaded: State<'_, Downloaded>) -> Result<(), String> {
    let ready = downloaded.0.lock().map_err(|e| e.to_string())?;
    let (update, bytes) = ready.as_ref().ok_or("nothing has been downloaded")?;
    update.install(bytes).map_err(|e| e.to_string())?;
    app.restart()
}
