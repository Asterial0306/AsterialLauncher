use std::{
    fmt::Write as _,
    path::{Path, PathBuf},
    process::Command as ProcessCommand,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, Runtime, State, ipc::Channel};
use tauri_plugin_http::reqwest::{Client, ClientBuilder, Url};
use tokio::io::AsyncWriteExt;

use crate::api::Result;

#[derive(Default)]
pub struct UpdateDownloadState {
    cancel: Arc<AtomicBool>,
}

pub fn init<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("updates")
        .setup(|app, _| {
            app.manage(UpdateDownloadState::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            download_update_installer,
            cancel_update_download,
            install_update_installer,
        ])
        .build()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadProgress {
    pub downloaded: u64,
    pub total: Option<u64>,
}

fn launcher_user_agent() -> String {
    format!("AsterialLauncher/{}", env!("CARGO_PKG_VERSION"))
}

fn sanitize_file_name(file_name: &str) -> String {
    let base = Path::new(file_name)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("AsterialLauncher-update");
    let sanitized: String = base
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric()
                || matches!(character, '.' | '-' | '_')
            {
                character
            } else {
                '_'
            }
        })
        .collect();
    if sanitized.trim_matches('.').is_empty() {
        "AsterialLauncher-update".to_string()
    } else {
        sanitized
    }
}

fn parse_https_url(raw_url: &str) -> anyhow::Result<Url> {
    let url = Url::parse(raw_url)?;
    if url.scheme() != "https" {
        anyhow::bail!("Only HTTPS update downloads are supported.");
    }
    Ok(url)
}

fn updates_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf> {
    let directory = app.path().app_cache_dir()?.join("updates");
    std::fs::create_dir_all(&directory)?;
    Ok(directory)
}

async fn download_from_url(
    client: &Client,
    url: &Url,
    temp_path: &Path,
    expected_hash: &str,
    cancel: &AtomicBool,
    on_progress: &Channel<UpdateDownloadProgress>,
) -> anyhow::Result<()> {
    let mut response =
        client.get(url.clone()).send().await?.error_for_status()?;
    let total = response.content_length();
    let mut file = tokio::fs::File::create(temp_path).await?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();
    let _ = on_progress.send(UpdateDownloadProgress { downloaded, total });

    while let Some(chunk) = response.chunk().await? {
        if cancel.load(Ordering::SeqCst) {
            drop(file);
            let _ = tokio::fs::remove_file(temp_path).await;
            anyhow::bail!("Update download was cancelled.");
        }

        file.write_all(&chunk).await?;
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;

        if last_emit.elapsed() >= Duration::from_millis(120)
            || total == Some(downloaded)
        {
            let _ =
                on_progress.send(UpdateDownloadProgress { downloaded, total });
            last_emit = Instant::now();
        }
    }

    file.flush().await?;
    drop(file);

    let mut actual_hash = String::with_capacity(64);
    for byte in hasher.finalize() {
        let _ = write!(&mut actual_hash, "{byte:02x}");
    }

    if actual_hash != expected_hash {
        anyhow::bail!("The downloaded installer failed checksum verification.");
    }

    let _ = on_progress.send(UpdateDownloadProgress { downloaded, total });
    Ok(())
}

#[tauri::command]
pub async fn download_update_installer<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, UpdateDownloadState>,
    urls: Vec<String>,
    file_name: String,
    sha256: String,
    on_progress: Channel<UpdateDownloadProgress>,
) -> Result<String> {
    if urls.is_empty() {
        return Err(anyhow::anyhow!("No download URL was provided.").into());
    }

    let expected_hash = sha256.trim().to_ascii_lowercase();
    if expected_hash.len() != 64
        || !expected_hash
            .chars()
            .all(|character| character.is_ascii_hexdigit())
    {
        return Err(
            anyhow::anyhow!("A valid SHA-256 checksum is required.").into()
        );
    }

    state.cancel.store(false, Ordering::SeqCst);

    let target_dir = updates_dir(&app)?;
    let safe_name = sanitize_file_name(&file_name);
    let final_path = target_dir.join(&safe_name);
    let temp_path = target_dir.join(format!("{safe_name}.part"));
    let _ = std::fs::remove_file(&temp_path);

    let client = ClientBuilder::new()
        .user_agent(launcher_user_agent())
        .connect_timeout(Duration::from_secs(30))
        .build()?;

    let mut last_error: Option<anyhow::Error> = None;

    for raw_url in &urls {
        let url = match parse_https_url(raw_url) {
            Ok(url) => url,
            Err(error) => {
                last_error = Some(error);
                continue;
            }
        };

        match download_from_url(
            &client,
            &url,
            &temp_path,
            &expected_hash,
            &state.cancel,
            &on_progress,
        )
        .await
        {
            Ok(()) => {
                if final_path.exists() {
                    std::fs::remove_file(&final_path)?;
                }
                std::fs::rename(&temp_path, &final_path)?;
                return Ok(final_path.to_string_lossy().to_string());
            }
            Err(error) => {
                let _ = std::fs::remove_file(&temp_path);
                if state.cancel.load(Ordering::SeqCst) {
                    return Err(anyhow::anyhow!(
                        "Update download was cancelled."
                    )
                    .into());
                }
                last_error = Some(error);
            }
        }
    }

    Err(last_error
        .unwrap_or_else(|| anyhow::anyhow!("Update download failed."))
        .into())
}

#[tauri::command]
pub fn cancel_update_download(state: State<'_, UpdateDownloadState>) {
    state.cancel.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub async fn install_update_installer<R: Runtime>(
    app: AppHandle<R>,
    path: String,
) -> Result<()> {
    let canonical_updates_dir = updates_dir(&app)?.canonicalize()?;
    let installer = PathBuf::from(&path);
    if !installer.is_file() {
        return Err(anyhow::anyhow!(
            "The downloaded installer could not be found."
        )
        .into());
    }

    let canonical_installer = installer.canonicalize()?;
    if !canonical_installer.starts_with(&canonical_updates_dir) {
        return Err(anyhow::anyhow!(
            "Refusing to run an installer outside the update folder."
        )
        .into());
    }

    #[cfg(target_os = "windows")]
    ProcessCommand::new(&canonical_installer).spawn()?;
    #[cfg(target_os = "macos")]
    ProcessCommand::new("open")
        .arg(&canonical_installer)
        .spawn()?;
    #[cfg(target_os = "linux")]
    ProcessCommand::new("xdg-open")
        .arg(&canonical_installer)
        .spawn()?;

    app.exit(0);
    Ok(())
}
