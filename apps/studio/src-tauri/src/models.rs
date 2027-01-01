//! The models a service lists, asked for here so its key never reaches the window: the window names where the
//! address and the key are kept and gets back model names only.

use std::time::Duration;

use serde::Deserialize;

use crate::keys;

const PATIENCE: Duration = Duration::from_secs(10);
const BIGGEST: usize = 4 * 1024 * 1024;
const MOST: usize = 2000;

#[derive(Deserialize)]
struct Listed {
    data: Vec<One>,
}

#[derive(Deserialize)]
struct One {
    id: String,
}

/// `<base>/models`. A key goes only over `https`, or to this computer.
fn endpoint(base: &str, keyed: bool) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(&format!("{}/models", base.trim().trim_end_matches('/'))).map_err(|_| "That is not an address.".to_owned())?;
    let here = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    match url.scheme() {
        "https" => Ok(url),
        "http" if here || !keyed => Ok(url),
        "http" => Err("A key is only sent over https.".to_owned()),
        _ => Err("The address has to start with https:// or http://.".to_owned()),
    }
}

/// The ids in an OpenAI-style answer that a `.sb` can hold as they are.
fn names(body: &[u8]) -> Result<Vec<String>, String> {
    let listed: Listed = serde_json::from_slice(body).map_err(|_| "The service did not answer with a list of models.".to_owned())?;
    let mut ids: Vec<String> = listed.data.into_iter().map(|one| one.id).filter(|id| !id.is_empty() && id.len() <= 200 && !id.chars().any(|c| c.is_control() || c.is_whitespace() || c == '"' || c == '\\')).collect();
    ids.sort();
    ids.dedup();
    ids.truncate(MOST);
    Ok(ids)
}

async fn ask(base: &str, key: Option<&str>) -> Result<Vec<String>, String> {
    let url = endpoint(base, key.is_some())?;
    // a redirect could carry the key somewhere else
    let client = reqwest::Client::builder().timeout(PATIENCE).redirect(reqwest::redirect::Policy::none()).build().map_err(|e| e.to_string())?;
    let mut request = client.get(url);
    if let Some(key) = key {
        request = request.bearer_auth(key);
    }
    // what the service says is not repeated: it may quote what was sent
    let mut answer = request.send().await.map_err(|_| "The service did not answer.".to_owned())?;
    if !answer.status().is_success() {
        return Err(format!("The service answered {}.", answer.status().as_u16()));
    }
    let mut body = vec![];
    while let Some(part) = answer.chunk().await.map_err(|_| "The service did not answer.".to_owned())? {
        body.extend_from_slice(&part);
        if body.len() > BIGGEST {
            return Err("The list is too long.".to_owned());
        }
    }
    names(&body)
}

/// `url` is the address as written; `url_from` and `key` are the names it and the key are saved under.
#[tauri::command]
pub async fn list_models(url: Option<String>, url_from: Option<String>, key: Option<String>) -> Result<Vec<String>, String> {
    let wanted = [url_from.clone(), key.clone()].into_iter().flatten().collect::<Vec<_>>();
    let mut kept = tauri::async_runtime::spawn_blocking(move || wanted.into_iter().map(|name| keys::value(&name).map(|value| (name, value))).collect::<Result<std::collections::HashMap<_, _>, _>>())
        .await
        .map_err(|e| e.to_string())??;
    let base = match url_from {
        Some(name) => kept.get(&name).cloned().flatten().ok_or("The address has no value saved.")?,
        None => url.ok_or("There is no address.")?,
    };
    let key = match key {
        Some(name) => Some(kept.remove(&name).flatten().ok_or("The key has no value saved.")?),
        None => None,
    };
    ask(&base, key.as_deref()).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_is_not_sent_in_the_clear_over_a_network() {
        assert_eq!(endpoint("https://openrouter.ai/api/v1/", true).unwrap().as_str(), "https://openrouter.ai/api/v1/models");
        assert!(endpoint("http://localhost:11434/v1", true).is_ok());
        assert!(endpoint("http://ia.example.test/v1", false).is_ok());
        assert!(endpoint("http://ia.example.test/v1", true).is_err());
        assert!(endpoint("http://localhost.example.test/v1", true).is_err());
        assert!(endpoint("file:///etc/passwd", false).is_err());
        assert!(endpoint("nonsense", false).is_err());
    }

    #[test]
    fn only_names_a_file_can_hold_are_listed() {
        let body = br#"{"data":[{"id":"b"},{"id":"openai/gpt-5"},{"id":"a b"},{"id":"q\"x"},{"id":""},{"id":"b"}]}"#;
        assert_eq!(names(body).unwrap(), ["b", "openai/gpt-5"]);
        assert!(names(b"<html>").is_err());
    }
}
