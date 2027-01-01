//! API keys live in the system keychain. The window can save one, remove one and ask whether one is there;
//! no command gives a value back.

use std::collections::HashMap;

use keyring::{Entry, Error};

const SERVICE: &str = "dev.samlang.studio";

/// The variables Sam reads for a provider. Nothing else can be written, removed or asked about.
const BASES: [&str; 6] = ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "OPENROUTER_API_KEY", "GROQ_API_KEY", "CUSTOM_OPENAI_API_KEY", "CUSTOM_OPENAI_BASE_URL"];
/// Windows keeps at most 2560 bytes, two for each character.
const LONGEST_VALUE: usize = 1280;
const MOST_NAMES: usize = 64;

/// The keychain, or a stand-in for it in tests.
trait Vault {
    fn set(&self, name: &str, value: &str) -> Result<(), Error>;
    fn get(&self, name: &str) -> Result<Option<String>, Error>;
    fn delete(&self, name: &str) -> Result<(), Error>;
}

struct Keychain(&'static str);

impl Vault for Keychain {
    fn set(&self, name: &str, value: &str) -> Result<(), Error> {
        Entry::new(self.0, name)?.set_password(value)
    }
    fn get(&self, name: &str) -> Result<Option<String>, Error> {
        match Entry::new(self.0, name)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(Error::NoEntry) => Ok(None),
            Err(error) => Err(error),
        }
    }
    fn delete(&self, name: &str) -> Result<(), Error> {
        match Entry::new(self.0, name)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(error) => Err(error),
        }
    }
}

/// A variable of the list, alone or with a profile's suffix: `OPENAI_API_KEY_WORK`.
fn known(name: &str) -> bool {
    let plain = |suffix: &str| !suffix.is_empty() && suffix.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_');
    // the keys of "Call an API" cards have a prefix of their own
    let of_card = name.strip_prefix("STUDIO_API_").is_some_and(plain);
    name.len() <= 80 && (of_card || BASES.iter().any(|base| name == *base || name.strip_prefix(base).and_then(|rest| rest.strip_prefix('_')).is_some_and(plain)))
}

/// Names that change how programs run or where they sign in. The window keeps the same list.
const RESERVED: [&str; 35] = ["PATH", "PATHEXT", "HOME", "SHELL", "USER", "LOGNAME", "LANG", "TERM", "TMP", "TEMP", "TMPDIR", "PWD", "IFS", "ENV", "BASH_ENV", "ZDOTDIR", "PERL5LIB", "PERL5OPT", "RUBYOPT", "RUBYLIB", "SYSTEMROOT", "WINDIR", "COMSPEC", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "PSMODULEPATH", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "GH_TOKEN", "GITHUB_TOKEN", "CDPATH", "GLOBIGNORE"];
const RESERVED_STARTS: [&str; 16] = ["LD_", "DYLD_", "NODE_", "BUN_", "GIT_", "SSH_", "SAM_", "STUDIO_", "XDG_", "PYTHON_", "JAVA_", "NPM_", "SSL_", "CURL_", "ANTHROPIC_", "CLAUDE_"];

/// The variable a project's saved value goes in: `SB_<16 hex>_<NAME>` gives `NAME`.
fn of_project(name: &str) -> Option<&str> {
    let (mark, variable) = name.strip_prefix("SB_")?.split_once('_')?;
    let hex = mark.len() == 16 && mark.chars().all(|c| c.is_ascii_digit() || ('A'..='F').contains(&c));
    let plain = variable.len() <= 40
        && variable.starts_with(|c: char| c.is_ascii_uppercase())
        && variable.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_');
    let reserved = RESERVED.contains(&variable) || RESERVED_STARTS.iter().any(|start| variable.starts_with(start)) || variable.starts_with("OPENCODE_");
    (hex && plain && !reserved).then_some(variable)
}

fn check(name: &str) -> Result<(), String> {
    if known(name) || of_project(name).is_some() { Ok(()) } else { Err("That is not the name of a key.".to_owned()) }
}

/// Some errors carry the secret's bytes inside: their message is ours, never theirs.
fn explain(error: Error) -> String {
    match error {
        Error::BadEncoding(_) | Error::BadDataFormat(..) => "The saved key is damaged: remove it and add it again.".to_owned(),
        other => format!("The system keychain did not answer: {other}"),
    }
}

fn save(vault: &impl Vault, name: &str, value: &str) -> Result<(), String> {
    check(name)?;
    let value = value.trim();
    if value.is_empty() {
        return Err("The key is empty.".to_owned());
    }
    // a line break would end up inside a request's headers
    if value.chars().count() > LONGEST_VALUE || value.chars().any(char::is_control) {
        return Err("That does not look like a key: it is too long or has line breaks.".to_owned());
    }
    vault.set(name, value).map_err(explain)
}

fn remove(vault: &impl Vault, name: &str) -> Result<(), String> {
    check(name)?;
    vault.delete(name).map_err(explain)
}

fn saved(vault: &impl Vault, names: Vec<String>) -> Result<Vec<String>, String> {
    if names.len() > MOST_NAMES {
        return Err("Too many names at once.".to_owned());
    }
    // every name is checked before the keychain is asked about any
    names.iter().try_for_each(|name| check(name))?;
    let mut found = vec![];
    for name in names {
        if vault.get(&name).map_err(explain)?.is_some() {
            found.push(name);
        }
    }
    Ok(found)
}

/// The environment of a run: each variable of the flow with its saved key. Never leaves the native side.
fn fill(vault: &impl Vault, wanted: &HashMap<String, String>) -> Result<HashMap<String, String>, String> {
    if wanted.len() > MOST_NAMES {
        return Err("Too many names at once.".to_owned());
    }
    // both sides are checked first, so a run can never set `PATH` or `LD_PRELOAD`: a project's value only fills the
    // variable it is named after, and any other only a key variable
    wanted.iter().try_for_each(|(variable, name)| match of_project(name) {
        Some(own) if own == variable => Ok(()),
        Some(_) => Err("That value belongs to another variable.".to_owned()),
        None if known(variable) && known(name) => Ok(()),
        None => Err("That is not the name of a key.".to_owned()),
    })?;
    let mut env = HashMap::new();
    for (variable, name) in wanted {
        if let Some(value) = vault.get(name).map_err(explain)? {
            env.insert(variable.clone(), value);
        }
    }
    Ok(env)
}

/// A saved value, for Studio's own requests; no command hands it to the window.
pub(crate) fn value(name: &str) -> Result<Option<String>, String> {
    check(name)?;
    Keychain(SERVICE).get(name).map_err(explain)
}

pub(crate) fn environment(wanted: &HashMap<String, String>) -> Result<HashMap<String, String>, String> {
    fill(&Keychain(SERVICE), wanted)
}

async fn apart<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_key(name: String, value: String) -> Result<(), String> {
    apart(move || save(&Keychain(SERVICE), &name, &value)).await
}

#[tauri::command]
pub async fn remove_key(name: String) -> Result<(), String> {
    apart(move || remove(&Keychain(SERVICE), &name)).await
}

/// Which of these keys are saved.
#[tauri::command]
pub async fn saved_keys(names: Vec<String>) -> Result<Vec<String>, String> {
    apart(move || saved(&Keychain(SERVICE), names)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// Keeps keys in memory and notes every call, or fails as told.
    #[derive(Default)]
    struct Fake {
        kept: RefCell<HashMap<String, String>>,
        calls: RefCell<usize>,
        broken: bool,
    }

    impl Fake {
        fn touch(&self) -> Result<(), Error> {
            *self.calls.borrow_mut() += 1;
            if self.broken { Err(Error::BadEncoding(b"sk-secret".to_vec())) } else { Ok(()) }
        }
    }

    impl Vault for Fake {
        fn set(&self, name: &str, value: &str) -> Result<(), Error> {
            self.touch()?;
            self.kept.borrow_mut().insert(name.to_owned(), value.to_owned());
            Ok(())
        }
        fn get(&self, name: &str) -> Result<Option<String>, Error> {
            self.touch()?;
            Ok(self.kept.borrow().get(name).cloned())
        }
        fn delete(&self, name: &str) -> Result<(), Error> {
            self.touch()?;
            self.kept.borrow_mut().remove(name);
            Ok(())
        }
    }

    fn names(list: &[&str]) -> Vec<String> {
        list.iter().map(|n| (*n).to_owned()).collect()
    }

    #[test]
    fn a_key_is_saved_reported_and_removed() {
        let vault = Fake::default();
        save(&vault, "OPENAI_API_KEY", "  sk-one \n").unwrap();
        save(&vault, "OPENAI_API_KEY_WORK", "sk-two").unwrap();
        assert_eq!(vault.kept.borrow()["OPENAI_API_KEY"], "sk-one");
        remove(&vault, "OPENAI_API_KEY").unwrap();
        assert_eq!(saved(&vault, names(&["OPENAI_API_KEY", "OPENAI_API_KEY_WORK", "GROQ_API_KEY"])).unwrap(), ["OPENAI_API_KEY_WORK"]);
    }

    #[test]
    fn asking_what_is_saved_gives_names_and_never_values() {
        let vault = Fake::default();
        save(&vault, "GROQ_API_KEY", "sk-secret").unwrap();
        assert!(!saved(&vault, names(&["GROQ_API_KEY"])).unwrap().join(" ").contains("sk-secret"));
    }

    #[test]
    fn a_name_outside_the_list_never_reaches_the_keychain() {
        let vault = Fake::default();
        for bad in ["PATH", "LD_PRELOAD", "openai_api_key", "A_API_KEY", "OPENAI_API_KEYS", "OPENAI_API_KEY_", "OPENAI_API_KEY_a", "OPENAI_API_KEY_A B", "OPENAI_API_KEY_Á", "XOPENAI_API_KEY", ""] {
            assert!(save(&vault, bad, "value").is_err(), "{bad}");
            assert!(remove(&vault, bad).is_err(), "{bad}");
            assert!(saved(&vault, names(&["OPENAI_API_KEY", bad])).is_err(), "{bad}");
        }
        assert!(!known(&format!("OPENAI_API_KEY_{}", "A".repeat(80))));
        assert_eq!(*vault.calls.borrow(), 0);
    }

    #[test]
    fn a_value_that_is_not_a_key_is_refused() {
        let vault = Fake::default();
        for bad in ["", "   ", "sk\r\nX-Injected: 1", "sk\0", &"a".repeat(LONGEST_VALUE + 1)] {
            let error = save(&vault, "OPENAI_API_KEY", bad).unwrap_err();
            assert!(bad.trim().is_empty() || !error.contains(bad.trim()), "the message repeats the value");
        }
        assert_eq!(*vault.calls.borrow(), 0);
        save(&vault, "OPENAI_API_KEY", &"a".repeat(LONGEST_VALUE)).unwrap();
    }

    #[test]
    fn errors_never_carry_the_secret() {
        let vault = Fake { broken: true, ..Fake::default() };
        for error in [save(&vault, "OPENAI_API_KEY", "sk-secret").unwrap_err(), remove(&vault, "OPENAI_API_KEY").unwrap_err(), saved(&vault, names(&["OPENAI_API_KEY"])).unwrap_err()] {
            // the bytes of "sk-secret" would show as numbers: `115, 107`
            assert!(!error.contains("secret") && !error.contains("115"), "{error}");
        }
    }

    #[test]
    fn a_run_only_gets_key_variables() {
        let vault = Fake::default();
        save(&vault, "OPENAI_API_KEY_WORK", "sk-work").unwrap();
        let pair = |a: &str, b: &str| HashMap::from([(a.to_owned(), b.to_owned())]);
        assert_eq!(fill(&vault, &pair("OPENAI_API_KEY", "OPENAI_API_KEY_WORK")).unwrap()["OPENAI_API_KEY"], "sk-work");
        assert!(fill(&vault, &pair("GROQ_API_KEY", "GROQ_API_KEY")).unwrap().is_empty());
        let before = *vault.calls.borrow();
        for bad in ["PATH", "LD_PRELOAD", "HOME"] {
            assert!(fill(&vault, &pair(bad, "OPENAI_API_KEY_WORK")).is_err(), "{bad}");
            assert!(fill(&vault, &pair("OPENAI_API_KEY", bad)).is_err(), "{bad}");
        }
        assert_eq!(*vault.calls.borrow(), before);
    }

    #[test]
    fn a_project_value_only_fills_its_own_variable() {
        let vault = Fake::default();
        let stored = "SB_0123456789ABCDEF_SCADA_TOKEN";
        save(&vault, stored, "t-one").unwrap();
        let pair = |a: &str, b: &str| HashMap::from([(a.to_owned(), b.to_owned())]);
        assert_eq!(fill(&vault, &pair("SCADA_TOKEN", stored)).unwrap()["SCADA_TOKEN"], "t-one");
        assert!(fill(&vault, &pair("OTHER", stored)).is_err());
        assert!(fill(&vault, &pair("PATH", stored)).is_err());
        for bad in ["PATH", "LD_PRELOAD", "NODE_OPTIONS", "ANTHROPIC_BASE_URL", "GIT_SSH_COMMAND", "lower", "1A", ""] {
            assert!(save(&vault, &format!("SB_0123456789ABCDEF_{bad}"), "v").is_err(), "{bad}");
        }
        for bad in ["SB_0123_X", "SB_0123456789abcdef_X", "SB__X", "X_SB_0123456789ABCDEF_Y"] {
            assert!(save(&vault, bad, "v").is_err(), "{bad}");
        }
    }

    #[test]
    fn the_list_asked_about_has_a_limit() {
        let vault = Fake::default();
        assert!(saved(&vault, vec!["OPENAI_API_KEY".to_owned(); MOST_NAMES + 1]).is_err());
        assert_eq!(*vault.calls.borrow(), 0);
    }

    /// Against the real keychain, under another service name, leaving nothing behind: `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn the_real_keychain_keeps_and_forgets() {
        let vault = Keychain("dev.samlang.studio.test");
        let name = format!("OPENAI_API_KEY_TEST_{}", std::process::id());
        let other = format!("{name}_OTHER");
        let ask = || saved(&vault, vec![name.clone(), other.clone()]).unwrap();
        assert!(ask().is_empty());
        save(&vault, &name, "not-a-real-key").unwrap();
        save(&vault, &name, "replaced").unwrap();
        let kept = Entry::new("dev.samlang.studio.test", &name).unwrap().get_password().unwrap();
        // another service does not see it: Studio's own keys are apart from the test's
        let apart = saved(&Keychain("dev.samlang.studio.test.other"), vec![name.clone()]).unwrap();
        let listed = ask();
        remove(&vault, &name).unwrap();
        remove(&vault, &name).unwrap();
        assert_eq!(kept, "replaced");
        assert!(apart.is_empty());
        assert_eq!(listed, [name.clone()]);
        assert!(ask().is_empty());
    }
}
