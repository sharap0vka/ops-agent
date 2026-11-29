//! Чтение и безопасная запись реестра: хеш, резервные копии, атомарная замена.

use std::fs;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

pub const MAX_BACKUPS: usize = 5;

pub fn sha256_hex(text: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    format!("{:x}", hasher.finalize())
}

pub fn read_inventory(path: &Path) -> Result<(String, String), String> {
    let text = fs::read_to_string(path)
        .map_err(|error| format!("не удалось прочитать {}: {error}", path.display()))?;
    let hash = sha256_hex(&text);
    Ok((text, hash))
}

fn backup_prefix(path: &Path) -> String {
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_default();
    format!("{name}.bak-")
}

pub fn list_backups(path: &Path) -> Vec<PathBuf> {
    let dir = path.parent().unwrap_or_else(|| Path::new("."));
    let prefix = backup_prefix(path);
    let mut backups: Vec<PathBuf> = fs::read_dir(dir)
        .map(|entries| {
            entries
                .filter_map(|entry| entry.ok())
                .map(|entry| entry.path())
                .filter(|candidate| {
                    candidate
                        .file_name()
                        .map(|name| name.to_string_lossy().starts_with(&prefix))
                        .unwrap_or(false)
                })
                .collect()
        })
        .unwrap_or_default();
    backups.sort();
    backups.reverse();
    backups
}

pub fn prune_backups(path: &Path, keep: usize) -> usize {
    let mut removed = 0;
    for stale in list_backups(path).into_iter().skip(keep) {
        if fs::remove_file(&stale).is_ok() {
            removed += 1;
        }
    }
    removed
}

fn timestamp() -> String {
    chrono::Utc::now().format("%Y-%m-%dT%H-%M-%S-%fZ").to_string()
}

pub enum WriteResult {
    Ok { hash: String, backup_path: PathBuf },
    Conflict { hash: String },
}

pub fn write_inventory(
    path: &Path,
    text: &str,
    expected_hash: Option<&str>,
    force: bool,
) -> Result<WriteResult, String> {
    let current = fs::read_to_string(path)
        .map_err(|error| format!("не удалось прочитать {}: {error}", path.display()))?;
    let current_hash = sha256_hex(&current);

    if !force {
        if let Some(expected) = expected_hash {
            if current_hash != expected {
                return Ok(WriteResult::Conflict { hash: current_hash });
            }
        }
    }

    let backup_path = PathBuf::from(format!("{}.bak-{}", path.display(), timestamp()));
    fs::copy(path, &backup_path)
        .map_err(|error| format!("не удалось создать резервную копию: {error}"))?;
    prune_backups(path, MAX_BACKUPS);

    let dir = path.parent().unwrap_or_else(|| Path::new("."));
    let temp = dir.join(format!(
        ".inventory.tmp-{}-{}",
        std::process::id(),
        chrono::Utc::now().timestamp_millis()
    ));
    fs::write(&temp, text).map_err(|error| {
        let _ = fs::remove_file(&temp);
        format!("не удалось записать временный файл: {error}")
    })?;
    fs::rename(&temp, path).map_err(|error| {
        let _ = fs::remove_file(&temp);
        format!("не удалось заменить файл: {error}")
    })?;

    Ok(WriteResult::Ok {
        hash: sha256_hex(text),
        backup_path,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup(text: &str) -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().expect("временный каталог");
        let file = dir.path().join("inventory.md");
        fs::write(&file, text).expect("исходный файл");
        (dir, file)
    }

    fn write_ok(file: &Path, text: &str) -> WriteResult {
        let (_, hash) = read_inventory(file).expect("чтение перед записью");
        write_inventory(file, text, Some(&hash), false).expect("запись")
    }

    #[test]
    fn reads_text_and_hash() {
        let (_dir, file) = setup("строка");
        let (text, hash) = read_inventory(&file).expect("чтение");
        assert_eq!(text, "строка");
        assert_eq!(hash, sha256_hex("строка"));
    }

    #[test]
    fn missing_file_is_an_error() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("nope.md");
        assert!(read_inventory(&file).is_err());
    }

    #[test]
    fn write_creates_backup_and_updates_file() {
        let (_dir, file) = setup("старое");
        match write_ok(&file, "новое") {
            WriteResult::Ok { hash, backup_path } => {
                assert_eq!(hash, sha256_hex("новое"));
                assert_eq!(fs::read_to_string(&file).unwrap(), "новое");
                assert_eq!(fs::read_to_string(&backup_path).unwrap(), "старое");
            }
            WriteResult::Conflict { .. } => panic!("неожиданный конфликт"),
        }
        assert_eq!(list_backups(&file).len(), 1);
    }

    #[test]
    fn conflict_does_not_touch_file() {
        let (_dir, file) = setup("старое");
        let stale = sha256_hex("другой текст");
        match write_inventory(&file, "новое", Some(&stale), false).unwrap() {
            WriteResult::Conflict { hash } => assert_eq!(hash, sha256_hex("старое")),
            WriteResult::Ok { .. } => panic!("ожидался конфликт"),
        }
        assert_eq!(fs::read_to_string(&file).unwrap(), "старое");
        assert!(list_backups(&file).is_empty());
    }

    #[test]
    fn force_overwrites_on_conflict() {
        let (_dir, file) = setup("старое");
        let result = write_inventory(&file, "новое", Some(&sha256_hex("устаревший")), true).unwrap();
        assert!(matches!(result, WriteResult::Ok { .. }));
        assert_eq!(fs::read_to_string(&file).unwrap(), "новое");
    }

    #[test]
    fn no_temp_files_left_after_write() {
        let (_dir, file) = setup("старое");
        write_ok(&file, "новое");
        let leftovers: Vec<String> = fs::read_dir(file.parent().unwrap())
            .unwrap()
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .filter(|name| name.starts_with(".inventory.tmp-"))
            .collect();
        assert!(leftovers.is_empty(), "остались временные файлы: {leftovers:?}");
    }

    #[test]
    fn keeps_at_most_five_backups() {
        let (_dir, file) = setup("старт");
        for index in 0..8 {
            match write_ok(&file, &format!("версия {index}")) {
                WriteResult::Ok { .. } => {}
                WriteResult::Conflict { .. } => panic!("конфликт при последовательной записи"),
            }
        }
        assert!(list_backups(&file).len() <= MAX_BACKUPS);
    }
}
