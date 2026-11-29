//! Чтение и безопасная запись файлов каталога: хеш, резервные копии, атомарная замена.

use std::fs;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

pub const MAX_BACKUPS: usize = 5;
pub const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;

pub fn sha256_hex(text: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    format!("{:x}", hasher.finalize())
}

fn check_size(path: &Path, size: u64) -> Result<(), String> {
    if size > MAX_FILE_BYTES {
        return Err(format!(
            "файл {} больше {} МиБ",
            path.display(),
            MAX_FILE_BYTES / 1024 / 1024
        ));
    }
    Ok(())
}

pub fn read_file(path: &Path) -> Result<(String, String), String> {
    let metadata = fs::metadata(path)
        .map_err(|error| format!("не удалось прочитать {}: {error}", path.display()))?;
    check_size(path, metadata.len())?;
    let text = fs::read_to_string(path)
        .map_err(|error| format!("не удалось прочитать {}: {error}", path.display()))?;
    let hash = sha256_hex(&text);
    Ok((text, hash))
}

pub fn read_backup(path: &Path) -> Result<String, String> {
    fs::read_to_string(path)
        .map_err(|error| format!("не удалось прочитать резервную копию {}: {error}", path.display()))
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
    Ok {
        hash: String,
        backup_path: PathBuf,
    },
    Conflict {
        hash: String,
    },
}

pub fn write_file(
    path: &Path,
    text: &str,
    expected_hash: Option<&str>,
    force: bool,
) -> Result<WriteResult, String> {
    check_size(path, text.len() as u64)?;
    let exists = path.exists();
    let current = if exists {
        fs::read_to_string(path)
            .map_err(|error| format!("не удалось прочитать {}: {error}", path.display()))?
    } else {
        String::new()
    };
    let current_hash = if exists { sha256_hex(&current) } else { String::new() };

    if !force {
        if let Some(expected) = expected_hash {
            if current_hash != expected {
                return Ok(WriteResult::Conflict { hash: current_hash });
            }
        }
    }

    let backup_path = if exists {
        let backup = PathBuf::from(format!("{}.bak-{}", path.display(), timestamp()));
        fs::copy(path, &backup)
            .map_err(|error| format!("не удалось создать резервную копию: {error}"))?;
        prune_backups(path, MAX_BACKUPS);
        backup
    } else {
        PathBuf::new()
    };

    let dir = path.parent().unwrap_or_else(|| Path::new("."));
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| "file".to_string());
    let temp = dir.join(format!(
        ".{}.tmp-{}-{}",
        file_name,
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
        let file = dir.path().join("inventory.yaml");
        fs::write(&file, text).expect("исходный файл");
        (dir, file)
    }

    fn write_ok(file: &Path, text: &str) -> WriteResult {
        let (_, hash) = read_file(file).expect("чтение перед записью");
        write_file(file, text, Some(&hash), false).expect("запись")
    }

    #[test]
    fn reads_text_and_hash() {
        let (_dir, file) = setup("строка");
        let (text, hash) = read_file(&file).expect("чтение");
        assert_eq!(text, "строка");
        assert_eq!(hash, sha256_hex("строка"));
    }

    #[test]
    fn missing_file_is_an_error() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("nope.yaml");
        assert!(read_file(&file).is_err());
    }

    #[test]
    fn oversized_file_is_rejected() {
        let (_dir, file) = setup("x");
        let huge = "x".repeat((MAX_FILE_BYTES + 1) as usize);
        assert!(write_file(&file, &huge, None, true).is_err());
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
        match write_file(&file, "новое", Some(&stale), false).unwrap() {
            WriteResult::Conflict { hash } => assert_eq!(hash, sha256_hex("старое")),
            WriteResult::Ok { .. } => panic!("ожидался конфликт"),
        }
        assert_eq!(fs::read_to_string(&file).unwrap(), "старое");
        assert!(list_backups(&file).is_empty());
    }

    #[test]
    fn force_overwrites_on_conflict() {
        let (_dir, file) = setup("старое");
        let result = write_file(&file, "новое", Some(&sha256_hex("устаревший")), true).unwrap();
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
            .filter(|name| name.contains(".tmp-"))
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

    #[test]
    fn creates_missing_file_without_backup() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("new.yaml");
        match write_file(&file, "version: 1\nservers: []\n", None, false).unwrap() {
            WriteResult::Ok { backup_path, .. } => assert!(backup_path.as_os_str().is_empty()),
            WriteResult::Conflict { .. } => panic!("неожиданный конфликт"),
        }
        assert_eq!(fs::read_to_string(&file).unwrap(), "version: 1\nservers: []\n");
        assert!(list_backups(&file).is_empty());
    }

    #[test]
    fn reads_backup_text() {
        let (_dir, file) = setup("старое");
        match write_ok(&file, "новое") {
            WriteResult::Ok { backup_path, .. } => {
                assert_eq!(read_backup(&backup_path).unwrap(), "старое");
            }
            WriteResult::Conflict { .. } => panic!("неожиданный конфликт"),
        }
    }
}
