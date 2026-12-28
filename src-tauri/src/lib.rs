use tauri::AppHandle;

#[cfg(not(target_os = "android"))]
const KEYRING_SERVICE: &str = "com.grainroom.editor";

#[cfg(not(target_os = "android"))]
fn keyring_entry(key: &str) -> Result<keyring::Entry, String> {
  keyring::Entry::new(KEYRING_SERVICE, key).map_err(|e| e.to_string())
}

#[cfg(not(target_os = "android"))]
fn keyring_delete(key: &str) -> Result<(), String> {
  match keyring_entry(key)?.delete_credential() {
    Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
    Err(e) => Err(e.to_string()),
  }
}

#[cfg(target_os = "android")]
fn secret_file_path(app: &AppHandle, key: &str) -> Result<std::path::PathBuf, String> {
  use tauri::Manager;
  let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("secrets");
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  let safe: String = key
    .chars()
    .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
    .collect();
  Ok(dir.join(format!("{safe}.secret")))
}

#[cfg(target_os = "android")]
fn remove_secret_file(app: &AppHandle, key: &str) -> Result<(), String> {
  let path = secret_file_path(app, key)?;
  if path.exists() {
    std::fs::remove_file(path).map_err(|e| e.to_string())?;
  }
  Ok(())
}

#[tauri::command]
fn secret_get(app: AppHandle, key: String) -> Result<String, String> {
  #[cfg(not(target_os = "android"))]
  {
    let _ = app;
    match keyring_entry(&key)?.get_password() {
      Ok(val) => Ok(val),
      Err(keyring::Error::NoEntry) => Ok(String::new()),
      Err(e) => Err(e.to_string()),
    }
  }
  #[cfg(target_os = "android")]
  {
    let path = secret_file_path(&app, &key)?;
    if !path.exists() {
      return Ok(String::new());
    }
    std::fs::read_to_string(path).map_err(|e| e.to_string())
  }
}

#[tauri::command]
fn secret_set(app: AppHandle, key: String, value: String) -> Result<(), String> {
  let trimmed = value.trim().to_string();
  #[cfg(not(target_os = "android"))]
  {
    let _ = app;
    if trimmed.is_empty() {
      keyring_delete(&key)
    } else {
      keyring_entry(&key)?.set_password(&trimmed).map_err(|e| e.to_string())
    }
  }
  #[cfg(target_os = "android")]
  {
    if trimmed.is_empty() {
      remove_secret_file(&app, &key)
    } else {
      let path = secret_file_path(&app, &key)?;
      std::fs::write(path, trimmed).map_err(|e| e.to_string())
    }
  }
}

#[tauri::command]
fn secret_remove(app: AppHandle, key: String) -> Result<(), String> {
  #[cfg(not(target_os = "android"))]
  {
    let _ = app;
    keyring_delete(&key)
  }
  #[cfg(target_os = "android")]
  {
    remove_secret_file(&app, &key)
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_sql::Builder::default().build())
    .plugin(tauri_plugin_fs::init())
    .invoke_handler(tauri::generate_handler![secret_get, secret_set, secret_remove])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
