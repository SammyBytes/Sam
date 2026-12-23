//! API keys live in the system keychain. The window can save one, remove one and ask whether one is there;
//! no command gives a value back.

use keyring::Entry;

const SERVICE: &str = "dev.samlang.studio";

/// Only the names Sam reads for a provider, with a profile's suffix: `OPENAI_API_KEY`, `OPENAI_API_KEY_WORK`.
fn known(name: &str) -> bool {
    name.len() <= 80
        && name.starts_with(|c: char| c.is_ascii_uppercase())
        && name.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
        && ["_API_KEY", "_BASE_URL"].iter().any(|kind| name.contains(kind))
}

fn entry(service: &str, name: &str) -> Result<Entry, String> {
    if !known(name) {
        return Err(format!("{name} is not the name of a key."));
    }
    Entry::new(service, name).map_err(explain)
}

fn explain(error: keyring::Error) -> String {
    format!("The system keychain did not answer: {error}")
}

#[tauri::command]
pub async fn save_key(name: String, value: String) -> Result<(), String> {
    let value = value.trim().to_owned();
    if value.is_empty() {
        return Err("The key is empty.".to_owned());
    }
    tauri::async_runtime::spawn_blocking(move || entry(SERVICE, &name)?.set_password(&value).map_err(explain))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn remove_key(name: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || match entry(SERVICE, &name)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(explain(error)),
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Which of these keys are saved.
#[tauri::command]
pub async fn saved_keys(names: Vec<String>) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut saved = vec![];
        for name in names {
            match entry(SERVICE, &name)?.get_password() {
                Ok(_) => saved.push(name),
                Err(keyring::Error::NoEntry) => {}
                Err(error) => return Err(explain(error)),
            }
        }
        Ok(saved)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_key_names_are_accepted() {
        assert!(known("OPENAI_API_KEY") && known("OPENAI_API_KEY_WORK") && known("CUSTOM_OPENAI_BASE_URL"));
        for bad in ["PATH", "openai_api_key", "A_API_KEY; rm", "_API_KEY", ""] {
            assert!(!known(bad), "{bad}");
        }
    }

    /// Writes to the real keychain, under another service name, and cleans up: run by hand with `--ignored`.
    #[test]
    #[ignore]
    fn the_keychain_keeps_and_forgets() {
        let entry = entry("dev.samlang.studio.test", "TEST_API_KEY").unwrap();
        entry.set_password("not-a-real-key").unwrap();
        assert_eq!(entry.get_password().unwrap(), "not-a-real-key");
        entry.delete_credential().unwrap();
        assert!(matches!(entry.get_password(), Err(keyring::Error::NoEntry)));
    }
}
