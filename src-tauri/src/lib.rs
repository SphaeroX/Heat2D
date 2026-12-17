// Desktop-Hülle von Heat2D (Task_22). Die App selbst ist die Web-App aus `dist/` in WebView2 (Chromium mit
// WebGPU; ohne nutzbare GPU wählt die App den CPU-Modus). Dateien öffnen/speichern laufen über die File System
// Access API von WebView2 (native Windows-Dialoge).
//
// Rauchtest: `Heat2D.exe --smoke=<datei>` – die App rechnet einige Bilder, schreibt einen JSON-Bericht in die
// Datei und beendet sich (Exit-Code 0 = bestanden). Ausgewertet von tests/desktop/smoke.test.ts.

use std::sync::Mutex;

struct Smoke(Mutex<Option<String>>);

/// Ziel des Rauchtests (None = normaler Start).
#[tauri::command]
fn smoke_mode(state: tauri::State<Smoke>) -> bool {
  state.0.lock().map(|s| s.is_some()).unwrap_or(false)
}

/// Bericht des Rauchtests schreiben und die App beenden.
#[tauri::command]
fn smoke_done(app: tauri::AppHandle, state: tauri::State<Smoke>, report: String, ok: bool) {
  if let Ok(guard) = state.0.lock() {
    if let Some(path) = guard.as_ref() {
      let _ = std::fs::write(path, report);
    }
  }
  app.exit(if ok { 0 } else { 1 });
}

/// Grafikkarten des Systems (Task_68: Hinweis, wenn auf einem Zwei-GPU-System die integrierte aktiv ist).
/// WebGPU nennt nur den gewählten Adapter; die Liste kommt unter Windows aus Win32_VideoController.
#[tauri::command]
async fn system_gpus() -> Vec<String> {
  tauri::async_runtime::spawn_blocking(list_gpus).await.unwrap_or_default()
}

#[cfg(windows)]
fn list_gpus() -> Vec<String> {
  use std::os::windows::process::CommandExt;
  const CREATE_NO_WINDOW: u32 = 0x0800_0000;
  std::process::Command::new("powershell")
    .args([
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-CimInstance Win32_VideoController).Name",
    ])
    .creation_flags(CREATE_NO_WINDOW)
    .output()
    .ok()
    .filter(|o| o.status.success())
    .map(|o| {
      String::from_utf8_lossy(&o.stdout)
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect()
    })
    .unwrap_or_default()
}

#[cfg(not(windows))]
fn list_gpus() -> Vec<String> {
  Vec::new()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let smoke = std::env::args().find_map(|a| a.strip_prefix("--smoke=").map(|s| s.to_string()));
  tauri::Builder::default()
    .manage(Smoke(Mutex::new(smoke)))
    .invoke_handler(tauri::generate_handler![smoke_mode, smoke_done, system_gpus])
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
    .expect("Heat2D konnte nicht gestartet werden");
}
