//! Конфиг приложения и диагностический журнал запуска.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde_json::{json, Value};

const MAX_LOG_BYTES: u64 = 256 * 1024;
const LOG_TAIL_LINES: usize = 200;
const APP_DIR: &str = "ops-agent-inventory";
const PORTABLE_DIR: &str = "ops-agent-inventory-data";

static DATA_DIR: OnceLock<PathBuf> = OnceLock::new();

/// Каталог данных: сначала профиль, затем переносимый каталог рядом с exe,
/// затем LocalAppData и Temp. Выбор кэшируется на время работы.
pub fn config_dir() -> PathBuf {
    DATA_DIR.get_or_init(resolve_data_dir).clone()
}

fn resolve_data_dir() -> PathBuf {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(appdata) = std::env::var_os("APPDATA") {
        candidates.push(PathBuf::from(appdata).join(APP_DIR));
    } else if let Some(config) = dirs::config_dir() {
        candidates.push(config.join(APP_DIR));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.join(PORTABLE_DIR));
        }
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        candidates.push(PathBuf::from(local).join(APP_DIR));
    }
    candidates.push(std::env::temp_dir().join(APP_DIR));

    choose_data_dir(candidates).unwrap_or_else(|| std::env::temp_dir().join(APP_DIR))
}

fn choose_data_dir(candidates: Vec<PathBuf>) -> Option<PathBuf> {
    candidates.into_iter().find(|candidate| is_writable(candidate))
}

fn is_writable(dir: &Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(format!(".write-check-{}", std::process::id()));
    let written = fs::write(&probe, b"1").is_ok();
    let _ = fs::remove_file(&probe);
    written
}

pub fn config_path() -> PathBuf {
    config_dir().join("config.json")
}

/// Каталог WebView2: по возможности LocalAppData (не синхронизируется с профилем),
/// иначе — рядом с остальными данными приложения.
pub fn webview_dir() -> PathBuf {
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let candidate = PathBuf::from(local).join(APP_DIR).join("webview2");
        if is_writable(&candidate) {
            return candidate;
        }
    }
    config_dir().join("webview2")
}

pub fn log_path() -> PathBuf {
    config_dir().join("startup.log")
}

pub fn read_config() -> Value {
    read_config_at(&config_path())
}

fn read_config_at(path: &Path) -> Value {
    let Ok(text) = fs::read_to_string(path) else {
        return json!({});
    };
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    match serde_json::from_str::<Value>(text) {
        Ok(value @ Value::Object(_)) => value,
        _ => json!({}),
    }
}

pub fn save_config(patch: &Value) -> Value {
    save_config_at(&config_dir(), patch)
}

fn save_config_at(dir: &Path, patch: &Value) -> Value {
    let path = dir.join("config.json");
    let mut current = read_config_at(&path);
    if let (Value::Object(target), Value::Object(source)) = (&mut current, patch) {
        for (key, value) in source {
            target.insert(key.clone(), value.clone());
        }
    }
    let _ = fs::create_dir_all(dir);
    if let Ok(text) = serde_json::to_string_pretty(&current) {
        let _ = fs::write(&path, text);
    }
    current
}

pub fn log(message: &str) {
    let dir = config_dir();
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    let path = log_path();
    let stamp = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(file, "{stamp} {message}");
    }
    rotate_log(&path);
}

fn rotate_log(path: &Path) {
    let Ok(metadata) = fs::metadata(path) else {
        return;
    };
    if metadata.len() <= MAX_LOG_BYTES {
        return;
    }
    let Ok(text) = fs::read_to_string(path) else {
        return;
    };
    let lines: Vec<&str> = text.lines().collect();
    let start = lines.len().saturating_sub(LOG_TAIL_LINES);
    let _ = fs::write(path, format!("{}\n", lines[start..].join("\n")));
}

#[cfg(windows)]
pub fn webview2_version() -> Option<String> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;

    const GUID: &str = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    let candidates = [
        (
            HKEY_LOCAL_MACHINE,
            format!("SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{GUID}"),
        ),
        (
            HKEY_LOCAL_MACHINE,
            format!("SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{GUID}"),
        ),
        (
            HKEY_CURRENT_USER,
            format!("SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{GUID}"),
        ),
    ];

    for (root, subkey) in candidates {
        if let Ok(key) = RegKey::predef(root).open_subkey(&subkey) {
            if let Ok(version) = key.get_value::<String, _>("pv") {
                let version = version.trim().to_string();
                if !version.is_empty() && version != "0.0.0.0" {
                    return Some(version);
                }
            }
        }
    }
    None
}

#[cfg(not(windows))]
pub fn webview2_version() -> Option<String> {
    Some("not-windows".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writable_directory_is_accepted() {
        let dir = tempfile::tempdir().unwrap();
        assert!(is_writable(&dir.path().join("nested")));
    }

    #[test]
    fn path_below_a_file_is_rejected() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("file");
        fs::write(&file, "x").unwrap();
        assert!(!is_writable(&file.join("child")));
    }

    #[test]
    fn first_writable_candidate_wins() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("blocked");
        fs::write(&file, "x").unwrap();
        let writable = dir.path().join("data");
        let chosen = choose_data_dir(vec![file.join("child"), writable.clone()]);
        assert_eq!(chosen, Some(writable));
    }

    #[test]
    fn missing_config_is_empty_object() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(read_config_at(&dir.path().join("config.json")), json!({}));
    }

    #[test]
    fn save_config_merges_patch() {
        let dir = tempfile::tempdir().unwrap();
        save_config_at(dir.path(), &json!({ "lastPath": "C:\\repo\\inventory.md" }));
        let merged = save_config_at(dir.path(), &json!({ "theme": "light" }));
        assert_eq!(merged["lastPath"], json!("C:\\repo\\inventory.md"));
        assert_eq!(merged["theme"], json!("light"));

        let stored = read_config_at(&dir.path().join("config.json"));
        assert_eq!(stored["lastPath"], json!("C:\\repo\\inventory.md"));
        assert_eq!(stored["theme"], json!("light"));
    }

    #[test]
    fn corrupt_config_is_empty_object() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.json");
        fs::write(&path, "не json").unwrap();
        assert_eq!(read_config_at(&path), json!({}));
    }

    #[test]
    fn config_with_bom_is_readable() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.json");
        fs::write(&path, "\u{feff}{\"lastPath\":\"C:\\\\repo\\\\inventory.md\"}").unwrap();
        assert_eq!(
            read_config_at(&path)["lastPath"],
            json!("C:\\repo\\inventory.md")
        );
    }

    #[test]
    fn log_rotates_and_keeps_tail() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("startup.log");
        let mut text = String::new();
        for index in 0..400 {
            text.push_str(&format!("{index:04} {}\n", "x".repeat(1024)));
        }
        fs::write(&path, text).unwrap();
        rotate_log(&path);

        let stored = fs::read_to_string(&path).unwrap();
        let lines: Vec<&str> = stored.lines().collect();
        assert!(lines.len() <= LOG_TAIL_LINES + 1, "строк: {}", lines.len());
        assert!(stored.len() as u64 <= MAX_LOG_BYTES);
    }

    #[test]
    fn log_does_not_create_huge_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("startup.log");
        fs::write(&path, "строка\n").unwrap();
        rotate_log(&path);
        assert_eq!(fs::read_to_string(&path).unwrap(), "строка\n");
    }
}
