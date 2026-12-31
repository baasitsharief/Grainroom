use serde::{Deserialize, Serialize};
use sqlx::{
  sqlite::{SqliteConnectOptions, SqlitePoolOptions},
  FromRow, SqlitePool,
};
use std::str::FromStr;
use tauri::{AppHandle, Manager, State};

const ALLOWED_SECRET_KEYS: &[&str] = &["grainroom_gemini_api_key"];
const ALLOWED_PRESET_SOURCES: &[&str] = &["bundled", "ai_cached", "user_custom"];

struct DbState(SqlitePool);

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
struct PhotoRow {
  id: String,
  name: String,
  mime_type: String,
  width: i64,
  height: i64,
  created_at: i64,
  updated_at: i64,
  edit_state_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
struct PresetRow {
  id: String,
  source: String,
  payload_json: String,
}

fn validate_secret_key(key: &str) -> Result<&'static str, String> {
  ALLOWED_SECRET_KEYS
    .iter()
    .copied()
    .find(|allowed| *allowed == key)
    .ok_or_else(|| "Unsupported secret key".to_string())
}

fn validate_safe_id(id: &str) -> Result<&str, String> {
  if id.is_empty()
    || id.len() > 128
    || !id
      .chars()
      .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
  {
    return Err("Invalid identifier".to_string());
  }
  Ok(id)
}

fn validate_preset_source(source: &str) -> Result<&'static str, String> {
  ALLOWED_PRESET_SOURCES
    .iter()
    .copied()
    .find(|allowed| *allowed == source)
    .ok_or_else(|| "Invalid preset source".to_string())
}

async fn init_sqlite_pool(app: &AppHandle) -> Result<SqlitePool, String> {
  let app_data = app.path().app_data_dir().map_err(|e| e.to_string())?;
  std::fs::create_dir_all(&app_data).map_err(|e| e.to_string())?;
  let db_path = app_data.join("grainroom.db");
  let db_url = format!("sqlite:{}", db_path.to_string_lossy());
  let opts = SqliteConnectOptions::from_str(&db_url)
    .map_err(|e| e.to_string())?
    .create_if_missing(true);

  let pool = SqlitePoolOptions::new()
    .max_connections(4)
    .connect_with(opts)
    .await
    .map_err(|e| e.to_string())?;

  sqlx::query(
    "CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      edit_state_json TEXT NOT NULL
    );",
  )
  .execute(&pool)
  .await
  .map_err(|e| e.to_string())?;

  sqlx::query(
    "CREATE TABLE IF NOT EXISTS presets (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );",
  )
  .execute(&pool)
  .await
  .map_err(|e| e.to_string())?;

  Ok(pool)
}

#[tauri::command]
async fn db_list_photos(state: State<'_, DbState>) -> Result<Vec<PhotoRow>, String> {
  sqlx::query_as::<_, PhotoRow>(
    "SELECT id, name, mime_type, width, height, created_at, updated_at, edit_state_json
     FROM photos
     ORDER BY created_at DESC",
  )
  .fetch_all(&state.0)
  .await
  .map_err(|e| e.to_string())
}

#[tauri::command]
async fn db_save_photo(state: State<'_, DbState>, photo: PhotoRow) -> Result<(), String> {
  let id = validate_safe_id(&photo.id)?;
  sqlx::query(
    "INSERT OR REPLACE INTO photos (id, name, mime_type, width, height, created_at, updated_at, edit_state_json)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
  )
  .bind(id)
  .bind(&photo.name)
  .bind(&photo.mime_type)
  .bind(photo.width)
  .bind(photo.height)
  .bind(photo.created_at)
  .bind(photo.updated_at)
  .bind(&photo.edit_state_json)
  .execute(&state.0)
  .await
  .map_err(|e| e.to_string())?;
  Ok(())
}

#[tauri::command]
async fn db_update_photo_edit_state(
  state: State<'_, DbState>,
  id: String,
  edit_state_json: String,
  updated_at: i64,
) -> Result<(), String> {
  let safe_id = validate_safe_id(&id)?;
  sqlx::query("UPDATE photos SET edit_state_json = ?1, updated_at = ?2 WHERE id = ?3")
    .bind(&edit_state_json)
    .bind(updated_at)
    .bind(safe_id)
    .execute(&state.0)
    .await
    .map_err(|e| e.to_string())?;
  Ok(())
}

#[tauri::command]
async fn db_delete_photos(state: State<'_, DbState>, ids: Vec<String>) -> Result<(), String> {
  if ids.is_empty() {
    return Ok(());
  }
  for id in &ids {
    validate_safe_id(id)?;
  }
  let mut tx = state.0.begin().await.map_err(|e| e.to_string())?;
  for id in &ids {
    sqlx::query("DELETE FROM photos WHERE id = ?1")
      .bind(id)
      .execute(&mut *tx)
      .await
      .map_err(|e| e.to_string())?;
  }
  tx.commit().await.map_err(|e| e.to_string())?;
  Ok(())
}

#[tauri::command]
async fn db_list_presets(state: State<'_, DbState>) -> Result<Vec<PresetRow>, String> {
  sqlx::query_as::<_, PresetRow>("SELECT id, source, payload_json FROM presets")
    .fetch_all(&state.0)
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn db_save_preset(state: State<'_, DbState>, preset: PresetRow) -> Result<(), String> {
  let id = validate_safe_id(&preset.id)?;
  let source = validate_preset_source(&preset.source)?;
  sqlx::query("INSERT OR REPLACE INTO presets (id, source, payload_json) VALUES (?1, ?2, ?3)")
    .bind(id)
    .bind(source)
    .bind(&preset.payload_json)
    .execute(&state.0)
    .await
    .map_err(|e| e.to_string())?;
  Ok(())
}

#[tauri::command]
async fn db_delete_preset(state: State<'_, DbState>, id: String) -> Result<(), String> {
  let safe_id = validate_safe_id(&id)?;
  sqlx::query("DELETE FROM presets WHERE id = ?1")
    .bind(safe_id)
    .execute(&state.0)
    .await
    .map_err(|e| e.to_string())?;
  Ok(())
}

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
mod android_keystore {
  use jni::objects::{JClass, JObject, JString, JValue};
  use jni::{JNIEnv, JavaVM};

  fn with_helper<T>(
    f: impl FnOnce(&mut JNIEnv, JClass, JObject) -> Result<T, jni::errors::Error>,
  ) -> Result<T, String> {
    let ctx = ndk_context::android_context();
    let vm = unsafe { JavaVM::from_raw(ctx.vm().cast()) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let context = unsafe { JObject::from_raw(ctx.context().cast()) };

    let class_loader = env
      .call_method(&context, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])
      .and_then(|v| v.l())
      .map_err(|e| e.to_string())?;
    let class_name = env
      .new_string("com.grainroom.editor.KeystoreHelper")
      .map_err(|e| e.to_string())?;
    let helper_obj = env
      .call_method(
        &class_loader,
        "loadClass",
        "(Ljava/lang/String;)Ljava/lang/Class;",
        &[JValue::Object(&class_name)],
      )
      .and_then(|v| v.l())
      .map_err(|e| e.to_string())?;
    let helper_class: JClass = helper_obj.into();

    f(&mut env, helper_class, context).map_err(|e| {
      let _ = env.exception_clear();
      e.to_string()
    })
  }

  pub fn get(key: &str) -> Result<String, String> {
    with_helper(|env, cls, ctx| {
      let jkey = env.new_string(key)?;
      let obj = env
        .call_static_method(
          cls,
          "getSecret",
          "(Landroid/content/Context;Ljava/lang/String;)Ljava/lang/String;",
          &[JValue::Object(&ctx), JValue::Object(&jkey)],
        )?
        .l()?;
      if obj.is_null() {
        return Ok(String::new());
      }
      let jstr: JString = obj.into();
      let rust_str: String = env.get_string(&jstr)?.into();
      Ok(rust_str)
    })
  }

  pub fn set(key: &str, value: &str) -> Result<(), String> {
    with_helper(|env, cls, ctx| {
      let jkey = env.new_string(key)?;
      let jval = env.new_string(value)?;
      env.call_static_method(
        cls,
        "setSecret",
        "(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V",
        &[
          JValue::Object(&ctx),
          JValue::Object(&jkey),
          JValue::Object(&jval),
        ],
      )?;
      Ok(())
    })
  }

  pub fn remove(key: &str) -> Result<(), String> {
    with_helper(|env, cls, ctx| {
      let jkey = env.new_string(key)?;
      env.call_static_method(
        cls,
        "removeSecret",
        "(Landroid/content/Context;Ljava/lang/String;)V",
        &[JValue::Object(&ctx), JValue::Object(&jkey)],
      )?;
      Ok(())
    })
  }
}

#[tauri::command]
fn secret_get(app: AppHandle, key: String) -> Result<String, String> {
  let key = validate_secret_key(&key)?;
  let _ = app;
  #[cfg(not(target_os = "android"))]
  {
    match keyring_entry(key)?.get_password() {
      Ok(val) => Ok(val),
      Err(keyring::Error::NoEntry) => Ok(String::new()),
      Err(e) => Err(e.to_string()),
    }
  }
  #[cfg(target_os = "android")]
  {
    android_keystore::get(key)
  }
}

#[tauri::command]
fn secret_set(app: AppHandle, key: String, value: String) -> Result<(), String> {
  let key = validate_secret_key(&key)?;
  let trimmed = value.trim().to_string();
  let _ = app;
  #[cfg(not(target_os = "android"))]
  {
    if trimmed.is_empty() {
      keyring_delete(key)
    } else {
      keyring_entry(key)?.set_password(&trimmed).map_err(|e| e.to_string())
    }
  }
  #[cfg(target_os = "android")]
  {
    if trimmed.is_empty() {
      android_keystore::remove(key)
    } else {
      android_keystore::set(key, &trimmed)
    }
  }
}

#[tauri::command]
fn secret_remove(app: AppHandle, key: String) -> Result<(), String> {
  let key = validate_secret_key(&key)?;
  let _ = app;
  #[cfg(not(target_os = "android"))]
  {
    keyring_delete(key)
  }
  #[cfg(target_os = "android")]
  {
    android_keystore::remove(key)
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_dialog::init())
    .invoke_handler(tauri::generate_handler![
      secret_get,
      secret_set,
      secret_remove,
      db_list_photos,
      db_save_photo,
      db_update_photo_edit_state,
      db_delete_photos,
      db_list_presets,
      db_save_preset,
      db_delete_preset,
    ])
    .setup(|app| {
      let pool = tauri::async_runtime::block_on(init_sqlite_pool(app.handle()))
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
      app.manage(DbState(pool));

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
