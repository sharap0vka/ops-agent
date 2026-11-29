//! Команды, доступные интерфейсу через Tauri invoke. Через IPC ходят только примитивы.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::{config, save};

#[derive(Serialize)]
pub struct ReadResult {
    pub path: String,
    pub text: String,
    pub hash: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WritePayload {
    pub file_path: String,
    pub text: String,
    #[serde(default)]
    pub expected_hash: Option<String>,
    #[serde(default)]
    pub force: bool,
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
pub async fn pick_file() -> Option<String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Выберите servers/inventory.md")
            .add_filter("Markdown", &["md"])
            .pick_file()
            .map(|path| path.to_string_lossy().to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
pub fn read_inventory(path: String) -> Result<ReadResult, String> {
    let target = absolute(&path);
    let (text, hash) = save::read_inventory(&target)?;
    Ok(ReadResult {
        path: target.to_string_lossy().to_string(),
        text,
        hash,
    })
}

#[tauri::command]
pub fn write_inventory(payload: WritePayload) -> Result<Value, String> {
    let target = absolute(&payload.file_path);
    match save::write_inventory(
        &target,
        &payload.text,
        payload.expected_hash.as_deref(),
        payload.force,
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
