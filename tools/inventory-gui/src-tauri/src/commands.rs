//! Команды, доступные интерфейсу через Tauri invoke. Через IPC ходят только примитивы.

use std::path::PathBuf;

use serde::Deserialize;
use serde_json::{json, Value};

use crate::catalog::{self, BackupInfo, CatalogScan};
use crate::{config, hostcheck, save};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WritePayload {
    pub root: String,
    pub rel: String,
    pub text: String,
    #[serde(default)]
    pub expected_hash: Option<String>,
    #[serde(default)]
    pub force: bool,
    #[serde(default)]
    pub create: bool,
}

fn absolute(path: &str) -> PathBuf {
    std::path::absolute(path).unwrap_or_else(|_| PathBuf::from(path))
}

#[tauri::command]
pub fn init_config() -> Value {
    json!({ "config": config::read_config() })
}

#[tauri::command]
pub fn get_config() -> Value {
    config::read_config()
}

#[tauri::command]
pub fn set_config(patch: Value) -> Value {
    config::save_config(&patch)
}

#[tauri::command]
pub async fn pick_catalog() -> Option<String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Выберите корень каталога ops-agent")
            .pick_folder()
            .map(|path| path.to_string_lossy().to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
pub fn scan_catalog(root: String) -> Result<CatalogScan, String> {
    catalog::scan_catalog(&root)
}

#[tauri::command]
pub fn read_catalog_file(root: String, rel: String) -> Result<Value, String> {
    let (text, hash, modified) = catalog::read_catalog_file(&root, &rel)?;
    Ok(json!({
        "root": root,
        "rel": rel,
        "path": absolute(&root).to_string_lossy(),
        "text": text,
        "hash": hash,
        "modified": modified
    }))
}

#[tauri::command]
pub fn write_catalog_file(payload: WritePayload) -> Result<Value, String> {
    match catalog::write_catalog_file(
        &payload.root,
        &payload.rel,
        &payload.text,
        payload.expected_hash.as_deref(),
        payload.force,
        payload.create,
    )? {
        save::WriteResult::Ok { hash, backup_path } => Ok(json!({
            "ok": true,
            "hash": hash,
            "backupPath": backup_path.to_string_lossy(),
        })),
        save::WriteResult::Conflict { hash } => Ok(json!({
            "ok": false,
            "code": "CONFLICT",
            "hash": hash,
        })),
    }
}

#[tauri::command]
pub fn list_catalog_backups(root: String, rel: String) -> Result<Vec<BackupInfo>, String> {
    catalog::list_catalog_backups(&root, &rel)
}

#[tauri::command]
pub fn read_catalog_backup(root: String, rel: String, name: String) -> Result<String, String> {
    catalog::read_catalog_backup(&root, &rel, &name)
}

#[tauri::command]
pub fn read_legacy_inventory(root: String) -> Result<String, String> {
    catalog::read_legacy_inventory(&root)
}

#[tauri::command]
pub async fn check_host(host: String) -> Result<Value, String> {
    let result = tauri::async_runtime::spawn_blocking(move || hostcheck::check_host(&host))
        .await
        .map_err(|error| format!("проверка хоста не выполнилась: {error}"))?;
    serde_json::to_value(result).map_err(|error| format!("не удалось собрать результат: {error}"))
}

#[tauri::command]
pub fn get_diagnostics() -> Value {
    json!({
        "version": env!("CARGO_PKG_VERSION"),
        "dataDir": config::config_dir().to_string_lossy(),
        "logPath": config::log_path().to_string_lossy(),
        "configPath": config::config_path().to_string_lossy()
    })
}
