use std::io::Write;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::Manager;
use tauri_plugin_fs::FsExt;

static SAVE_SEQUENCE: AtomicU64 = AtomicU64::new(0);
const CURRENT_SKETCH_FORMAT_VERSION: u64 = 4;

fn validate_document(contents: &str, extension: &str) -> Result<(), String> {
    let document: serde_json::Value = serde_json::from_str(contents).map_err(|e| e.to_string())?;
    let valid = match extension {
        "sketch" => {
            document.get("format").and_then(serde_json::Value::as_str) == Some("SketchDraw")
                && document.get("version").and_then(serde_json::Value::as_u64)
                    == Some(CURRENT_SKETCH_FORMAT_VERSION)
        }
        _ => false,
    };
    if !valid {
        return Err("The document content does not match its file type.".into());
    }
    Ok(())
}

// Write next to the destination: rename must stay on the same filesystem.
// The file dialog or the matching authorize command must grant access first.
async fn atomic_save_document(
    app: tauri::AppHandle,
    path: String,
    contents: String,
    expected: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        save_document_atomic(app, path, contents, expected)
    })
    .await
    .map_err(|error| format!("Save worker failed: {error}"))?
}

#[tauri::command]
async fn atomic_save_sketch(
    app: tauri::AppHandle,
    path: String,
    contents: String,
    expected: Option<String>,
) -> Result<(), String> {
    atomic_save_document(app, path, contents, expected).await
}

#[tauri::command]
fn save_document_atomic(
    app: tauri::AppHandle,
    path: String,
    contents: String,
    expected: Option<String>,
) -> Result<(), String> {
    let target = std::path::PathBuf::from(&path);
    let extension = target
        .extension()
        .and_then(|ext| ext.to_str())
        .map(str::to_ascii_lowercase);
    if !target.is_absolute()
        || extension.as_deref() != Some("sketch")
        || !app.fs_scope().is_allowed(&target)
    {
        return Err(
            "The selected document path is not authorized. Use Save As to select it.".into(),
        );
    }
    validate_document(&contents, extension.as_deref().unwrap_or_default())?;
    let parent = target
        .parent()
        .ok_or("The destination has no parent folder.")?;
    let sequence = SAVE_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temporary = parent.join(format!(
        ".sketchdraw-{}-{}.tmp",
        std::process::id(),
        sequence
    ));
    let mut created_temporary = false;
    let result = (|| -> Result<(), String> {
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|e| e.to_string())?;
        created_temporary = true;
        file.write_all(contents.as_bytes())
            .map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        drop(file);
        // Check immediately before replacement, after the temporary file is flushed.
        if let Some(baseline) = expected {
            let current = std::fs::read_to_string(&target)
                .map_err(|e| format!("Could not check the destination: {e}"))?;
            if current != baseline {
                return Err(
                    "CONFLICT: The document changed on disk. Reload it or save a separate copy."
                        .into(),
                );
            }
        }
        // Rust uses replacement semantics on Windows (MoveFileExW).
        std::fs::rename(&temporary, &target)
            .map_err(|e| format!("Could not replace the document: {e}"))?;
        Ok(())
    })();
    if created_temporary {
        let _ = std::fs::remove_file(&temporary);
    }
    result
}

struct StartupFiles(Mutex<Vec<String>>);

#[tauri::command]
fn take_startup_files(files: tauri::State<'_, StartupFiles>) -> Vec<String> {
    files
        .0
        .lock()
        .map(|mut paths| std::mem::take(&mut *paths))
        .unwrap_or_default()
}

#[tauri::command]
fn authorize_sketch_file(app: tauri::AppHandle, path: String) -> Result<String, String> {
    let candidate = std::path::PathBuf::from(path);
    let is_sketch = candidate
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("sketch"));
    if !is_sketch {
        return Err("Only .sketch documents can be opened from Recent sketches.".into());
    }

    let canonical = candidate
        .canonicalize()
        .map_err(|error| format!("Could not access the selected sketch: {error}"))?;
    if !canonical.is_file() {
        return Err("The selected sketch is not a file.".into());
    }

    app.fs_scope()
        .allow_file(&canonical)
        .map_err(|error| format!("Could not grant access to the selected sketch: {error}"))?;
    canonical
        .into_os_string()
        .into_string()
        .map_err(|_| "The selected sketch path is not valid Unicode.".into())
}

#[tauri::command]
fn rename_sketch_file(
    app: tauri::AppHandle,
    path: String,
    file_name: String,
) -> Result<String, String> {
    let source = std::path::PathBuf::from(path);
    if !source.is_absolute()
        || !source
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("sketch"))
        || !app.fs_scope().is_allowed(&source)
    {
        return Err("The selected .sketch file is not authorized for renaming.".into());
    }
    let source = source
        .canonicalize()
        .map_err(|error| format!("Could not access the selected sketch: {error}"))?;
    let mut name = file_name.trim().to_owned();
    if name.is_empty()
        || name.len() > 180
        || name
            .chars()
            .any(|character| character.is_control() || "<>:\"/\\|?*".contains(character))
    {
        return Err(
            "Enter a valid file name without path separators or reserved characters.".into(),
        );
    }
    name = name.trim_end_matches([' ', '.']).to_owned();
    if name.is_empty() || name == "." || name == ".." {
        return Err("Enter a valid file name.".into());
    }
    let stem = name
        .strip_suffix(".sketch")
        .or_else(|| name.strip_suffix(".SKETCH"))
        .unwrap_or(&name);
    if stem.is_empty()
        || [
            "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7",
            "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
        ]
        .iter()
        .any(|reserved| stem.eq_ignore_ascii_case(reserved))
    {
        return Err("That name is reserved by Windows. Choose another name.".into());
    }
    if !name.to_lowercase().ends_with(".sketch") {
        name.push_str(".sketch");
    }
    let parent = source.parent().ok_or("The sketch has no parent folder.")?;
    let destination = parent.join(name);
    if destination == source {
        return source
            .into_os_string()
            .into_string()
            .map_err(|_| "The sketch path is not valid Unicode.".to_owned());
    }
    if destination.exists() {
        return Err("A file with that name already exists in this folder.".into());
    }
    app.fs_scope()
        .allow_file(&destination)
        .map_err(|error| format!("Could not authorize the renamed sketch: {error}"))?;
    std::fs::rename(&source, &destination)
        .map_err(|error| format!("Could not rename the sketch: {error}"))?;
    destination
        .into_os_string()
        .into_string()
        .map_err(|_| "The renamed sketch path is not valid Unicode.".into())
}

fn is_recent_sketch_path(path: &str) -> bool {
    if path.len() > 4096 {
        return false;
    }
    if !path.to_lowercase().ends_with(".sketch") {
        return false;
    }
    let candidate = std::path::PathBuf::from(path);
    candidate.is_absolute()
        && candidate
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("sketch"))
}

fn recent_sketch_identity(path: &str) -> String {
    let mut normalized = path.trim().replace('/', "\\");
    if normalized.to_lowercase().starts_with("\\\\?\\unc\\") {
        normalized = format!("\\\\{}", &normalized[8..]);
    } else if normalized.starts_with("\\\\?\\") {
        normalized = normalized[4..].to_string();
    }
    normalized.to_lowercase()
}

#[tauri::command]
fn load_recent_sketches(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not find app storage: {error}"))?
        .join("recent-sketches.json");
    let contents = match std::fs::read_to_string(path) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("Could not read recent sketches: {error}")),
    };
    let paths: Vec<String> = serde_json::from_str(&contents).unwrap_or_default();
    let mut recent = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for path in paths.into_iter().filter(|path| is_recent_sketch_path(path)) {
        if seen.insert(recent_sketch_identity(&path)) {
            recent.push(path);
        }
        if recent.len() == 8 {
            break;
        }
    }
    Ok(recent)
}

#[tauri::command]
fn save_recent_sketches(app: tauri::AppHandle, paths: Vec<String>) -> Result<(), String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not find app storage: {error}"))?;
    std::fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not create app storage: {error}"))?;
    let mut recent = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for path in paths.into_iter().filter(|path| is_recent_sketch_path(path)) {
        if seen.insert(recent_sketch_identity(&path)) {
            recent.push(path);
        }
        if recent.len() == 8 {
            break;
        }
    }
    let contents = serde_json::to_vec(&recent).map_err(|error| error.to_string())?;
    std::fs::write(directory.join("recent-sketches.json"), contents)
        .map_err(|error| format!("Could not save recent sketches: {error}"))
}

pub fn run() {
    let app = tauri::Builder::default()
        .manage(StartupFiles(Mutex::new(
            std::env::args()
                .skip(1)
                .filter(|argument| {
                    let argument = argument.to_lowercase();
                    argument.ends_with(".sketch")
                })
                .collect(),
        )))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|_app| {
            #[cfg(windows)]
            {
                _app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
                _app.handle().plugin(tauri_plugin_process::init())?;
                _app.handle()
                    .plugin(tauri_plugin_window_state::Builder::default().build())?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            take_startup_files,
            authorize_sketch_file,
            rename_sketch_file,
            atomic_save_sketch,
            load_recent_sketches,
            save_recent_sketches,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");
    app.run(|_, _| {});
}

#[cfg(test)]
mod tests {
    use super::validate_document;

    #[test]
    fn accepts_current_v4_sketch_format() {
        assert!(validate_document(
            r#"{"format":"SketchDraw","version":4,"canvas":{"activePageId":"page-1","pages":[]}}"#,
            "sketch"
        )
        .is_ok());
    }

    #[test]
    fn rejects_legacy_sketch_formats_for_new_saves() {
        for version in [1, 2, 3, 9, 10] {
            let contents = format!(r#"{{"format":"SketchDraw","version":{version}}}"#);
            let error = validate_document(&contents, "sketch").unwrap_err();
            assert_eq!(error, "The document content does not match its file type.");
        }
    }
}
