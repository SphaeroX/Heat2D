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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let smoke = std::env::args().find_map(|a| a.strip_prefix("--smoke=").map(|s| s.to_string()));
  tauri::Builder::default()
    .manage(Smoke(Mutex::new(smoke)))
    .invoke_handler(tauri::generate_handler![smoke_mode, smoke_done])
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
