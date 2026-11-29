//! Каталог ops-agent: скан, безопасное чтение и запись известных файлов.

use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Serialize;

use crate::save;

pub const INVENTORY_REL: &str = "servers/inventory.yaml";
pub const LEGACY_INVENTORY_REL: &str = "servers/inventory.md";

#[derive(Serialize, Clone)]
pub struct CatalogFile {
    pub rel: String,
    pub kind: String,
    pub title: String,
    pub bytes: u64,
    pub modified: u64,
}

#[derive(Serialize)]
pub struct CatalogScan {
    pub root: String,
    pub name: String,
    pub has_inventory: bool,
    pub legacy_inventory: bool,
    pub files: Vec<CatalogFile>,
    pub scripts: Vec<String>,
}

#[derive(Serialize)]
pub struct BackupInfo {
    pub name: String,
    pub bytes: u64,
    pub modified: u64,
}

fn canonical_dir(root: &str) -> Result<PathBuf, String> {
    let path = fs::canonicalize(root)
        .map_err(|error| format!("не удалось открыть каталог {root}: {error}"))?;
    if !path.is_dir() {
        return Err(format!("это не каталог: {}", path.display()));
    }
    Ok(path)
}

fn normalize_rel(rel: &str) -> String {
    rel.replace('\\', "/")
}

fn safe_file_name(name: &str) -> bool {
    !name.is_empty()
        && name != "."
        && name != ".."
        && !name.starts_with('.')
        && !name.contains('/')
        && !name.contains('\\')
        && name.ends_with(".md")
}

pub fn allowed_rel(rel: &str, for_write: bool) -> bool {
    let rel = normalize_rel(rel);
    if rel.is_empty() || rel.starts_with('/') || rel.contains("..") || rel.contains(':') {
        return false;
    }
    match rel.as_str() {
        INVENTORY_REL => true,
        "RULES.md" | "AGENTS.md" => true,
        "README.md" => !for_write,
        LEGACY_INVENTORY_REL => !for_write,
        _ => {
            if let Some(name) = rel.strip_prefix("playbooks/") {
                return safe_file_name(name);
            }
            if let Some(name) = rel.strip_prefix("templates/") {
                return safe_file_name(name);
            }
            if let Some(name) = rel.strip_prefix("reports/") {
                return !for_write && safe_file_name(name);
            }
            false
        }
    }
}

#[cfg(windows)]
fn path_starts_with(path: &Path, base: &Path) -> bool {
    let path = path.to_string_lossy().to_lowercase().replace('/', "\\");
    let base = base.to_string_lossy().to_lowercase().replace('/', "\\");
    path == base || path.starts_with(&(base + "\\"))
}

#[cfg(not(windows))]
fn path_starts_with(path: &Path, base: &Path) -> bool {
    path.starts_with(base)
}

pub fn resolve_rel(
    root: &Path,
    rel: &str,
    for_write: bool,
    allow_missing: bool,
) -> Result<PathBuf, String> {
    if !allowed_rel(rel, for_write) {
        return Err(format!("путь не разрешён: {rel}"));
    }
    let normalized = normalize_rel(rel);
    let relative = Path::new(&normalized);
    if relative.is_absolute() {
        return Err(format!("абсолютный путь запрещён: {rel}"));
    }
    for component in relative.components() {
        match component {
            Component::Normal(_) => {}
            _ => return Err(format!("недопустимый путь: {rel}")),
        }
    }
    let root = canonical_dir(&root.to_string_lossy())?;
    let joined = root.join(relative);
    match fs::canonicalize(&joined) {
        Ok(canonical) => {
            if !path_starts_with(&canonical, &root) {
                return Err(format!("файл вне каталога: {rel}"));
            }
            Ok(canonical)
        }
        Err(error) if allow_missing && error.kind() == std::io::ErrorKind::NotFound => {
            let parent = joined
                .parent()
                .ok_or_else(|| format!("недопустимый путь: {rel}"))?;
            let parent = fs::canonicalize(parent)
                .map_err(|_| format!("каталог для файла не найден: {rel}"))?;
            if !path_starts_with(&parent, &root) {
                return Err(format!("файл вне каталога: {rel}"));
            }
            Ok(parent.join(joined.file_name().unwrap_or_default()))
        }
        Err(error) => Err(format!("не удалось открыть {}: {error}", joined.display())),
    }
}

fn modified_seconds(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|metadata| metadata.modified())
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

fn file_title(path: &Path, fallback: &str) -> String {
    let Ok(text) = fs::read_to_string(path) else {
        return fallback.to_string();
    };
    for line in text.lines().take(40) {
        if let Some(title) = line.strip_prefix("# ") {
            let title = title.trim();
            if !title.is_empty() {
                return title.to_string();
            }
        }
    }
    fallback.to_string()
}

fn push_file(files: &mut Vec<CatalogFile>, root: &Path, rel: &str, kind: &str) {
    let path = root.join(rel);
    if !path.is_file() {
        return;
    }
    let bytes = fs::metadata(&path).map(|metadata| metadata.len()).unwrap_or(0);
    let fallback = Path::new(rel)
        .file_stem()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| rel.to_string());
    files.push(CatalogFile {
        rel: rel.to_string(),
        kind: kind.to_string(),
        title: file_title(&path, &fallback),
        bytes,
        modified: modified_seconds(&path),
    });
}

fn scan_scripts(root: &Path, relative: &str, out: &mut Vec<String>) {
    let dir = if relative.is_empty() {
        root.join("scripts")
    } else {
        root.join("scripts").join(relative)
    };
    let Ok(entries) = fs::read_dir(&dir) else {
        return;
    };
    for entry in entries.filter_map(|entry| entry.ok()) {
        let name = entry.file_name().to_string_lossy().to_string();
        let child_rel = if relative.is_empty() {
            name.clone()
        } else {
            format!("{relative}/{name}")
        };
        let path = entry.path();
        if path.is_dir() {
            scan_scripts(root, &child_rel, out);
        } else if path.is_file() {
            out.push(format!("scripts/{child_rel}"));
        }
    }
}

fn scan_dir(files: &mut Vec<CatalogFile>, root: &Path, dir: &str, kind: &str) {
    let Ok(entries) = fs::read_dir(root.join(dir)) else {
        return;
    };
    let mut names: Vec<String> = entries
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.path().is_file())
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .filter(|name| safe_file_name(name))
        .collect();
    names.sort();
    for name in names {
        push_file(files, root, &format!("{dir}/{name}"), kind);
    }
}

pub fn scan_catalog(root: &str) -> Result<CatalogScan, String> {
    let root_path = canonical_dir(root)?;
    let mut files = Vec::new();
    push_file(&mut files, &root_path, INVENTORY_REL, "inventory");
    push_file(&mut files, &root_path, "RULES.md", "instructions");
    push_file(&mut files, &root_path, "AGENTS.md", "instructions");
    push_file(&mut files, &root_path, "README.md", "readme");
    scan_dir(&mut files, &root_path, "playbooks", "playbook");
    scan_dir(&mut files, &root_path, "templates", "template");
    let mut scripts = Vec::new();
    scan_scripts(&root_path, "", &mut scripts);
    scripts.sort();
    let has_inventory = root_path.join(INVENTORY_REL).is_file();
    let legacy_inventory = root_path.join(LEGACY_INVENTORY_REL).is_file();
    let name = root_path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| root_path.display().to_string());
    Ok(CatalogScan {
        root: root_path.to_string_lossy().to_string(),
        name,
        has_inventory,
        legacy_inventory,
        files,
        scripts,
    })
}

pub fn read_catalog_file(root: &str, rel: &str) -> Result<(String, String, u64), String> {
    let root_path = canonical_dir(root)?;
    let path = resolve_rel(&root_path, rel, false, false)?;
    let (text, hash) = save::read_file(&path)?;
    Ok((text, hash, modified_seconds(&path)))
}

pub fn write_catalog_file(
    root: &str,
    rel: &str,
    text: &str,
    expected_hash: Option<&str>,
    force: bool,
    create: bool,
) -> Result<save::WriteResult, String> {
    let root_path = canonical_dir(root)?;
    let path = resolve_rel(&root_path, rel, true, create)?;
    save::write_file(&path, text, expected_hash, force)
}

pub fn list_catalog_backups(root: &str, rel: &str) -> Result<Vec<BackupInfo>, String> {
    let root_path = canonical_dir(root)?;
    let path = resolve_rel(&root_path, rel, false, false)?;
    let backups = save::list_backups(&path)
        .into_iter()
        .map(|backup| BackupInfo {
            name: backup
                .file_name()
                .map(|name| name.to_string_lossy().to_string())
                .unwrap_or_default(),
            bytes: fs::metadata(&backup).map(|metadata| metadata.len()).unwrap_or(0),
            modified: modified_seconds(&backup),
        })
        .collect();
    Ok(backups)
}

pub fn read_catalog_backup(root: &str, rel: &str, name: &str) -> Result<String, String> {
    let root_path = canonical_dir(root)?;
    let base = resolve_rel(&root_path, rel, false, false)?;
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err("недопустимое имя резервной копии".to_string());
    }
    let base_name = base
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default();
    if !name.starts_with(&format!("{base_name}.bak-")) {
        return Err("резервная копия не относится к этому файлу".to_string());
    }
    let candidate = base
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join(name);
    let canonical = fs::canonicalize(&candidate)
        .map_err(|error| format!("резервная копия не найдена: {error}"))?;
    if !path_starts_with(&canonical, &root_path) {
        return Err("резервная копия вне каталога".to_string());
    }
    save::read_backup(&canonical)
}

pub fn read_legacy_inventory(root: &str) -> Result<String, String> {
    let (text, _, _) = read_catalog_file(root, LEGACY_INVENTORY_REL)?;
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn setup() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("servers")).unwrap();
        fs::create_dir_all(dir.path().join("playbooks")).unwrap();
        fs::create_dir_all(dir.path().join("templates")).unwrap();
        fs::write(dir.path().join(INVENTORY_REL), "version: 1\nservers: []\n").unwrap();
        fs::write(dir.path().join("playbooks/nginx-5xx.md"), "# Плейбук: nginx-5xx\n").unwrap();
        fs::write(dir.path().join("templates/report.md"), "# Отчёт\n").unwrap();
        fs::write(dir.path().join("RULES.md"), "# Правила\n").unwrap();
        fs::write(dir.path().join("AGENTS.md"), "# Указатель\n").unwrap();
        dir
    }

    #[test]
    fn allowlist_accepts_known_paths_and_rejects_others() {
        assert!(allowed_rel(INVENTORY_REL, true));
        assert!(allowed_rel("RULES.md", true));
        assert!(allowed_rel("AGENTS.md", true));
        assert!(allowed_rel("playbooks/nginx-5xx.md", true));
        assert!(allowed_rel("templates/report.md", true));
        assert!(!allowed_rel("README.md", true));
        assert!(allowed_rel("README.md", false));
        assert!(!allowed_rel(LEGACY_INVENTORY_REL, true));
        assert!(allowed_rel(LEGACY_INVENTORY_REL, false));
        assert!(!allowed_rel("../secret.md", false));
        assert!(!allowed_rel("playbooks/../secret.md", true));
        assert!(!allowed_rel("playbooks/.hidden.md", true));
        assert!(!allowed_rel("scripts/run-remote.ps1", true));
        assert!(!allowed_rel("reports/report.md", true));
        assert!(allowed_rel("reports/report.md", false));
    }

    #[test]
    fn scan_finds_catalog_files() {
        let dir = setup();
        let scan = scan_catalog(dir.path().to_str().unwrap()).unwrap();
        assert!(scan.has_inventory);
        assert!(!scan.legacy_inventory);
        let rels: Vec<&str> = scan.files.iter().map(|file| file.rel.as_str()).collect();
        assert!(rels.contains(&INVENTORY_REL));
        assert!(rels.contains(&"playbooks/nginx-5xx.md"));
        assert!(rels.contains(&"templates/report.md"));
        assert!(rels.contains(&"RULES.md"));
        let playbook = scan.files.iter().find(|file| file.rel == "playbooks/nginx-5xx.md").unwrap();
        assert_eq!(playbook.title, "Плейбук: nginx-5xx");
    }

    #[test]
    fn read_and_write_inside_root() {
        let dir = setup();
        let root = dir.path().to_str().unwrap();
        let (text, hash, _) = read_catalog_file(root, "playbooks/nginx-5xx.md").unwrap();
        assert!(text.contains("nginx-5xx"));
        match write_catalog_file(root, "playbooks/nginx-5xx.md", "# Обновлено\n", Some(&hash), false, false).unwrap() {
            save::WriteResult::Ok { .. } => {}
            save::WriteResult::Conflict { .. } => panic!("неожиданный конфликт"),
        }
        let (updated, _, _) = read_catalog_file(root, "playbooks/nginx-5xx.md").unwrap();
        assert_eq!(updated, "# Обновлено\n");
        let backups = list_catalog_backups(root, "playbooks/nginx-5xx.md").unwrap();
        assert_eq!(backups.len(), 1);
        let backup = read_catalog_backup(root, "playbooks/nginx-5xx.md", &backups[0].name).unwrap();
        assert!(backup.contains("nginx-5xx"));
    }

    #[test]
    fn traversal_and_absolute_paths_are_rejected() {
        let dir = setup();
        let root = dir.path().to_str().unwrap();
        let secret = dir.path().parent().unwrap().join("secret.md");
        fs::write(&secret, "secret").unwrap();
        assert!(read_catalog_file(root, "../secret.md").is_err());
        assert!(read_catalog_file(root, secret.to_str().unwrap()).is_err());
    }

    #[test]
    fn legacy_inventory_is_read_only() {
        let dir = setup();
        fs::write(dir.path().join(LEGACY_INVENTORY_REL), "# old\n").unwrap();
        let root = dir.path().to_str().unwrap();
        let text = read_legacy_inventory(root).unwrap();
        assert!(text.contains("# old"));
        let scan = scan_catalog(root).unwrap();
        assert!(scan.legacy_inventory);
        assert!(write_catalog_file(root, LEGACY_INVENTORY_REL, "x", None, true, false).is_err());
    }

    #[test]
    fn creates_inventory_when_allowed() {
        let dir = setup();
        fs::remove_file(dir.path().join(INVENTORY_REL)).unwrap();
        let root = dir.path().to_str().unwrap();
        assert!(scan_catalog(root).unwrap().has_inventory == false);
        match write_catalog_file(root, INVENTORY_REL, "version: 1\nservers: []\n", None, false, true).unwrap() {
            save::WriteResult::Ok { .. } => {}
            save::WriteResult::Conflict { .. } => panic!("неожиданный конфликт"),
        }
        assert!(scan_catalog(root).unwrap().has_inventory);
        assert_eq!(read_catalog_file(root, INVENTORY_REL).unwrap().0, "version: 1\nservers: []\n");
    }

    #[test]
    fn write_rejects_unknown_file() {
        let dir = setup();
        let root = dir.path().to_str().unwrap();
        assert!(write_catalog_file(root, "playbooks/new.md", "x", None, true, false).is_err());
        assert!(write_catalog_file(root, "README.md", "x", None, true, false).is_err());
    }
}
