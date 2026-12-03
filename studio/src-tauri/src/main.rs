#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, State};

struct SidecarProcess {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    next_id: u64,
}

impl SidecarProcess {
    fn spawn() -> Result<Self, String> {
        let mut cmd = if let Some(bin) = resolve_backend_binary() {
            Command::new(bin)
        } else {
            let python = resolve_python_executable();
            let server_script = resolve_backend_script()?;
            let mut c = Command::new(&python);
            c.arg(&server_script);
            c
        };
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit());
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to start H4S backend sidecar ({cmd:?}): {e}"))?;

        let stdin = child.stdin.take().ok_or("Missing backend stdin")?;
        let stdout = child.stdout.take().ok_or("Missing backend stdout")?;
        Ok(Self {
            child,
            stdin,
            stdout: BufReader::new(stdout),
            next_id: 1,
        })
    }

    fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        let req = json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params,
        });
        let encoded = serde_json::to_string(&req).map_err(|e| e.to_string())?;
        writeln!(self.stdin, "{encoded}").map_err(|e| format!("Backend write failed: {e}"))?;
        self.stdin
            .flush()
            .map_err(|e| format!("Backend flush failed: {e}"))?;

        let mut line = String::new();
        let read = self
            .stdout
            .read_line(&mut line)
            .map_err(|e| format!("Backend read failed: {e}"))?;
        if read == 0 {
            return Err("Python backend closed stdout unexpectedly".to_string());
        }

        let resp: Value =
            serde_json::from_str(line.trim()).map_err(|e| format!("Invalid backend JSON: {e}"))?;
        if let Some(err) = resp.get("error") {
            let msg = err
                .get("message")
                .and_then(|m| m.as_str())
                .unwrap_or("Backend RPC error");
            return Err(msg.to_string());
        }
        Ok(resp.get("result").cloned().unwrap_or(Value::Null))
    }
}

impl Drop for SidecarProcess {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

struct BackendState {
    inner: Arc<Mutex<Option<SidecarProcess>>>,
    is_smoke: bool,
}

fn exe_search_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            dirs.push(dir.to_path_buf());
            // macOS .app bundle: Contents/MacOS/<exe> -> Contents/Resources
            if let Some(contents) = dir.parent() {
                dirs.push(contents.join("Resources"));
            }
        }
    }
    dirs
}

fn resolve_backend_binary() -> Option<PathBuf> {
    if let Ok(explicit) = std::env::var("H4S_BACKEND_BIN") {
        let p = PathBuf::from(explicit);
        if p.is_file() {
            return Some(p);
        }
    }
    let bin_name = if cfg!(target_os = "windows") {
        "h4s-backend.exe"
    } else {
        "h4s-backend"
    };
    for dir in exe_search_dirs() {
        let onedir = dir.join("h4s-backend").join(bin_name);
        if onedir.is_file() {
            return Some(onedir);
        }
        let onefile = dir.join(bin_name);
        if onefile.is_file() {
            return Some(onefile);
        }
    }
    None
}

fn resolve_python_executable() -> String {
    if let Ok(explicit) = std::env::var("H4S_PYTHON") {
        if !explicit.trim().is_empty() {
            return explicit;
        }
    }
    let rel = if cfg!(target_os = "windows") {
        "venv/Scripts/python.exe"
    } else {
        "venv/bin/python"
    };
    for dir in exe_search_dirs() {
        let candidate = dir.join(rel);
        if candidate.is_file() {
            return candidate.to_string_lossy().into_owned();
        }
    }
    if cfg!(target_os = "windows") {
        "python".to_string()
    } else {
        "python3".to_string()
    }
}

fn resolve_backend_script() -> Result<PathBuf, String> {
    if let Ok(explicit) = std::env::var("H4S_BACKEND_SCRIPT") {
        let p = PathBuf::from(explicit);
        if p.is_file() {
            return Ok(p);
        }
    }
    // Prefer bundled backend adjacent to the executable before dev source checkout.
    for dir in exe_search_dirs() {
        let bundled = dir.join("backend/h4s_backend/server.py");
        if bundled.is_file() {
            return Ok(bundled);
        }
    }
    let manifest_candidate =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../backend/h4s_backend/server.py");
    if manifest_candidate.is_file() {
        return Ok(manifest_candidate);
    }
    Err("Could not locate h4s-backend binary or backend/h4s_backend/server.py (set H4S_BACKEND_BIN or H4S_BACKEND_SCRIPT)".to_string())
}

#[tauri::command]
fn is_smoke_mode(state: State<'_, BackendState>) -> bool {
    state.is_smoke
}

#[tauri::command]
async fn sdk_rpc(
    state: State<'_, BackendState>,
    method: String,
    params: Option<Value>,
) -> Result<Value, String> {
    let inner = state.inner.clone();
    let payload = params.unwrap_or_else(|| json!({}));
    let method_name = method;
    tauri::async_runtime::spawn_blocking(move || {
        let mut guard = inner
            .lock()
            .map_err(|_| "Backend state mutex poisoned".to_string())?;
        if guard.is_none() {
            *guard = Some(SidecarProcess::spawn()?);
        }
        let result = guard
            .as_mut()
            .ok_or_else(|| "Backend unavailable".to_string())?
            .call(&method_name, payload);
        if result.is_err()
            && guard
                .as_mut()
                .and_then(|p| p.child.try_wait().ok().flatten())
                .is_some()
        {
            *guard = None;
        }
        result
    })
    .await
    .map_err(|e| format!("Backend worker join error: {e}"))?
}

#[tauri::command]
fn smoke_complete(app: AppHandle, payload: String) {
    println!("__H4S_STUDIO_SMOKE__:{payload}");
    let ok = serde_json::from_str::<Value>(&payload)
        .ok()
        .and_then(|v| v.get("ok").and_then(|b| b.as_bool()))
        .unwrap_or(false);
    app.exit(if ok { 0 } else { 1 });
}

fn main() {
    let is_smoke = std::env::args().any(|a| a == "--smoke")
        || std::env::var("H4S_SMOKE").as_deref() == Ok("1");

    tauri::Builder::default()
        .manage(BackendState {
            inner: Arc::new(Mutex::new(None)),
            is_smoke,
        })
        .invoke_handler(tauri::generate_handler![
            is_smoke_mode,
            sdk_rpc,
            smoke_complete
        ])
        .setup(move |app| {
            if is_smoke {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(25));
                    eprintln!("H4S Studio smoke test timed out after 25s");
                    handle.exit(2);
                });
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running HOI4 Modding Studio 2.0");
}
