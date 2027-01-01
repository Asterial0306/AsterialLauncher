//! A local, single-user Yggdrasil authentication server.
//!
//! This lets offline accounts (created with a custom username) have their
//! locally selected skin served to the game through authlib-injector. The
//! server only ever answers with the launcher's own offline accounts, so no
//! external network access is required for skins.

use std::sync::{Arc, OnceLock};

use base64::Engine;
use num_bigint::BigUint;
use serde_json::{Value, json};
use sha2::Digest as _;
use sqlx::{Row, SqlitePool};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::state::MinecraftSkinVariant;
use crate::state::minecraft_skins::CustomMinecraftSkin;

const AUTHLIB_INJECTOR_JAR: &[u8] = include_bytes!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/assets/authlib-injector.jar"
));

const SIGNING_KEY_N: &str = "ddc1fb5e2d27b5916661896cbda4cad2f7afedb6411a31182a5c3c0baaf9fed5395d8c5ff732e8b59b702b1b4ee8a064e986eda78da09c3c0afd99d6055c1c7667f3fe0b1a6ed82596fb90f7dc34a1f5a051562744bd167f5bfdd958df1c7b05e60f2969e2312c976240cce3bbfb0b7e833a60713bc5d5d7a350131e58b84d0089b2dd332c10990b6b831e9ac00e0dc89edc3613b9a74e2397fceabddcc65877456321e2d691d4e2b20f20b8b140228efc7f04cd260f811c81bbb2213d50e3f1a7f65e173c812c70df164b45cdfe3557a9dae13b37cde0d60ca9f2087ea10ad62fa6388dee9db8524f098dfad41a58196b734ef3dd6d6a9317478a0a35cc7935";
const SIGNING_KEY_D: &str = "1d911994caec7a76f2719ac316ddfbf4f8f549fa7cdfa32017b5c883bdbe2b4dfea20c6f57244086c63cc46295b8ca79e9f1058acb85588f60dfc33d17e5da1da76a8ebaa841932c1fdf56cad55f6720bac95d754ae2f336f3eafaa9b0c5b95965fd2b8664942ddfd947ce89a6aca831ac0982865673e0392a1b291168bed9f532dd87f7f213821613b4a002c54d754c2a2f0679348dfcd25d7ddeac8fb824f262b0674bb7f5da9d138a4457340ba79a7cc7c3869f48f84fae358865305d2fc51b0ef4cf7d4daf12b032e545a91182d2cbc8fcea2d88af4762b096c5d074cfafcd5b45d7e0207a3fa5bc4c2d6a76230c6ca2d4a2536a35b6cb3d33e16cacc799";
const SIGNING_PUBLIC_KEY_PEM: &str = "-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA3cH7Xi0ntZFmYYlsvaTK0vev7bZBGjEY\nKlw8C6r5/tU5XYxf9zLotZtwKxtO6KBk6Ybtp42gnDwK/ZnWBVwcdmfz/gsabtgllvuQ99w0ofWg\nUVYnRL0Wf1v92VjfHHsF5g8paeIxLJdiQMzju/sLfoM6YHE7xdXXo1ATHli4TQCJst0zLBCZC2uD\nHprADg3Intw2E7mnTiOX/Oq93MZYd0VjIeLWkdTisg8guLFAIo78fwTNJg+BHIG7siE9UOPxp/Ze\nFzyBLHDfFktFzf41V6na4Ts3zeDWDKnyCH6hCtYvpjiN7p24Uk8JjfrUGlgZa3NO891tapMXR4oK\nNcx5NQIDAQAB\n-----END PUBLIC KEY-----\n";

static YGGDRASIL_STATE: OnceLock<Arc<Mutex<Option<String>>>> = OnceLock::new();

/// Returns the base URL of the local Yggdrasil server, starting it if needed.
pub async fn ensure_running() -> crate::Result<String> {
    let state = YGGDRASIL_STATE
        .get_or_init(|| Arc::new(Mutex::new(None)))
        .clone();

    {
        let guard = state.lock().await;
        if let Some(base_url) = guard.as_ref() {
            return Ok(base_url.clone());
        }
    }

    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let addr = listener.local_addr()?;
    let base_url = format!("http://{}/", addr);
    let server_name = "AsterialLauncher Offline".to_string();

    tracing::info!(%addr, "Starting local Yggdrasil server");

    let base_url_for_spawn = base_url.clone();
    tokio::spawn(async move {
        loop {
            match listener.accept().await {
                Ok((stream, _)) => {
                    let base_url = base_url_for_spawn.clone();
                    let server_name = server_name.clone();
                    tokio::spawn(async move {
                        if let Err(err) =
                            handle_connection(stream, &base_url, &server_name)
                                .await
                        {
                            tracing::debug!(%err, "Yggdrasil connection error");
                        }
                    });
                }
                Err(err) => {
                    tracing::warn!(%err, "Yggdrasil accept error");
                    tokio::time::sleep(std::time::Duration::from_millis(50))
                        .await;
                }
            }
        }
    });

    let mut guard = state.lock().await;
    *guard = Some(base_url.clone());

    Ok(base_url)
}

/// Returns the path to the bundled authlib-injector jar, extracting it if needed.
pub fn authlib_injector_jar_path() -> crate::Result<std::path::PathBuf> {
    let state = crate::state::State::get_if_initialized().ok_or_else(|| {
        crate::ErrorKind::FSError("state not ready".to_string())
    })?;
    let dir = state.directories.settings_dir.join("agents");
    std::fs::create_dir_all(&dir)?;

    let hash = sha2::Sha256::digest(AUTHLIB_INJECTOR_JAR);
    let file_name = format!("authlib-injector-{}.jar", hex_encode(&hash[..8]));
    let path = dir.join(file_name);

    if !path.exists() {
        std::fs::write(&path, AUTHLIB_INJECTOR_JAR)?;
    }

    Ok(path)
}

struct OfflineAccount {
    id: Uuid,
    name: String,
    access_token: String,
    refresh_token: String,
    skin_key: Option<String>,
    skin_variant: Option<String>,
}

async fn load_offline_accounts(
    pool: &SqlitePool,
) -> crate::Result<Vec<OfflineAccount>> {
    let rows = sqlx::query(
        "SELECT uuid, username, access_token, refresh_token,
                offline_skin_key, offline_skin_variant
         FROM minecraft_users
         WHERE account_type = 'offline'",
    )
    .fetch_all(pool)
    .await?;

    let mut accounts = Vec::with_capacity(rows.len());
    for row in rows {
        accounts.push(OfflineAccount {
            id: Uuid::parse_str(&row.try_get::<String, _>("uuid")?)
                .unwrap_or_default(),
            name: row.try_get::<String, _>("username")?,
            access_token: row.try_get::<String, _>("access_token")?,
            refresh_token: row.try_get::<String, _>("refresh_token")?,
            skin_key: row.try_get::<Option<String>, _>("offline_skin_key")?,
            skin_variant: row
                .try_get::<Option<String>, _>("offline_skin_variant")?,
        });
    }
    Ok(accounts)
}

impl OfflineAccount {
    fn profile_json(&self) -> Value {
        json!({
            "id": self.id.simple().to_string(),
            "name": self.name
        })
    }

    fn variant(&self) -> MinecraftSkinVariant {
        match self.skin_variant.as_deref() {
            Some("SLIM") => MinecraftSkinVariant::Slim,
            _ => MinecraftSkinVariant::Classic,
        }
    }
}

async fn handle_connection(
    mut stream: TcpStream,
    base_url: &str,
    server_name: &str,
) -> crate::Result<()> {
    let mut buffer = [0u8; 8192];
    let mut total_read = 0usize;

    let (header_end, body_len) = loop {
        let n = stream.read(&mut buffer[total_read..]).await?;
        if n == 0 {
            return Ok(());
        }
        total_read += n;
        let raw = &buffer[..total_read];

        let Some(header_end) = find_header_end(raw) else {
            if total_read >= buffer.len() {
                return Ok(());
            }
            continue;
        };

        let header_text = String::from_utf8_lossy(&raw[..header_end]);
        let body_len = parse_body_length(&header_text).unwrap_or(0);
        if total_read >= header_end + body_len {
            break (header_end, body_len);
        }
        if header_end + body_len > buffer.len() {
            let _ = respond(
                &mut stream,
                HttpResponse::json(
                    413,
                    json!({"error": "InvalidRequest", "errorMessage": "body too large"}),
                ),
            )
            .await;
            return Ok(());
        }
    };

    let headers = String::from_utf8_lossy(&buffer[..header_end]);
    let body = &buffer[header_end..header_end + body_len];
    let (method, path) = parse_request_line(&headers);

    let response = route(&method, &path, body, base_url, server_name).await;

    respond(&mut stream, response).await?;
    Ok(())
}

fn find_header_end(data: &[u8]) -> Option<usize> {
    data.windows(4)
        .position(|w| w == b"\r\n\r\n")
        .map(|pos| pos + 4)
}

fn parse_body_length(headers: &str) -> Option<usize> {
    headers
        .lines()
        .find(|line| line.to_lowercase().starts_with("content-length:"))
        .and_then(|line| line.split(':').nth(1))
        .map(|value| value.trim().parse().unwrap_or(0))
}

fn parse_request_line(headers: &str) -> (String, String) {
    let line = headers.lines().next().unwrap_or_default();
    let mut parts = line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_string();
    let path = parts.next().unwrap_or("/").to_string();
    (method, path)
}

fn query_value<'a>(path: &'a str, key: &str) -> Option<&'a str> {
    let query = path.split_once('?')?.1;
    query.split('&').find_map(|pair| {
        let (name, value) = pair.split_once('=')?;
        (name == key).then_some(value)
    })
}

struct HttpResponse {
    status: u16,
    content_type: &'static str,
    body: Vec<u8>,
}

impl HttpResponse {
    fn json(status: u16, value: Value) -> Self {
        let body = serde_json::to_vec(&value).unwrap_or_default();
        Self {
            status,
            content_type: "application/json",
            body,
        }
    }

    fn png(status: u16, body: Vec<u8>) -> Self {
        Self {
            status,
            content_type: "image/png",
            body,
        }
    }

    fn no_content() -> Self {
        Self {
            status: 204,
            content_type: "application/json",
            body: Vec::new(),
        }
    }
}

async fn route(
    method: &str,
    path: &str,
    body: &[u8],
    base_url: &str,
    server_name: &str,
) -> HttpResponse {
    let normalized =
        path.split('?').next().unwrap_or("/").trim_end_matches('/');

    match (method, normalized) {
        ("GET", "/") | ("GET", "") => service_meta(server_name),
        ("GET", "/minecraftservices/player/certificates") => {
            HttpResponse::json(
                404,
                json!({"error": "NotFound", "errorMessage": "profile key disabled"}),
            )
        }
        ("GET", path)
            if path
                .starts_with("/sessionserver/session/minecraft/profile/") =>
        {
            let uuid_part = path
                .strip_prefix("/sessionserver/session/minecraft/profile/")
                .unwrap_or("");
            profile_response(uuid_part, base_url).await
        }
        ("POST", "/sessionserver/session/minecraft/join") => {
            join_response(body).await
        }
        ("GET", "/sessionserver/session/minecraft/hasJoined") => {
            has_joined_response(path, base_url).await
        }
        ("GET", "/minecraftservices/minecraft/profile") => {
            minecraft_profile_response(body).await
        }
        ("GET", path) if path.starts_with("/texture/") => {
            let key = path.strip_prefix("/texture/").unwrap_or("");
            texture_response(key).await
        }
        ("POST", "/authserver/authenticate") => authenticate(body).await,
        ("POST", "/authserver/refresh") => refresh(body).await,
        ("POST", "/authserver/validate") => validate(body).await,
        ("POST", "/authserver/invalidate") => HttpResponse::no_content(),
        ("POST", "/authserver/signout") => HttpResponse::no_content(),
        _ => HttpResponse::json(
            404,
            json!({"error": "NotFound", "errorMessage": "unknown endpoint"}),
        ),
    }
}

fn service_meta(server_name: &str) -> HttpResponse {
    HttpResponse::json(
        200,
        json!({
            "meta": {
                "serverName": server_name,
                "implementationName": "AsterialLauncher",
                "implementationVersion": env!("CARGO_PKG_VERSION"),
                "feature.non_email_login": true,
                "feature.no_mojang_namespace": true,
                "feature.enable_profile_key": false,
                "feature.legacy_skin_api": false,
                "feature.username_check": false
            },
            "skinDomains": ["127.0.0.1", "localhost"],
            "signaturePublickey": SIGNING_PUBLIC_KEY_PEM
        }),
    )
}

async fn authenticate(body: &[u8]) -> HttpResponse {
    let value: Value = match serde_json::from_slice(body) {
        Ok(value) => value,
        Err(_) => {
            return HttpResponse::json(
                400,
                json!({"error": "InvalidRequest", "errorMessage": "bad JSON"}),
            );
        }
    };

    let username = value.get("username").and_then(|v| v.as_str()).unwrap_or("");
    let client_token = value
        .get("clientToken")
        .and_then(|v| v.as_str())
        .map(ToOwned::to_owned);

    let state = match crate::state::State::get().await {
        Ok(state) => state,
        Err(_) => return service_unavailable(),
    };
    let accounts = match load_offline_accounts(&state.pool).await {
        Ok(accounts) => accounts,
        Err(_) => return service_unavailable(),
    };

    let Some(account) = accounts
        .iter()
        .find(|account| account.name.eq_ignore_ascii_case(username))
    else {
        return HttpResponse::json(
            403,
            json!({"error": "ForbiddenOperationException", "errorMessage": "Invalid credentials. Invalid username or password."}),
        );
    };

    auth_response(account, client_token.as_deref())
}

fn auth_response(
    account: &OfflineAccount,
    client_token: Option<&str>,
) -> HttpResponse {
    let client_token = client_token
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| account.refresh_token.clone());
    HttpResponse::json(
        200,
        json!({
            "accessToken": account.access_token,
            "clientToken": client_token,
            "availableProfiles": [account.profile_json()],
            "selectedProfile": account.profile_json(),
            "user": {
                "id": account.id.simple().to_string(),
                "username": account.name,
                "properties": []
            }
        }),
    )
}

async fn refresh(body: &[u8]) -> HttpResponse {
    let value: Value = match serde_json::from_slice(body) {
        Ok(value) => value,
        Err(_) => {
            return HttpResponse::json(
                400,
                json!({"error": "InvalidRequest", "errorMessage": "bad JSON"}),
            );
        }
    };

    let access_token = value
        .get("accessToken")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let client_token = value.get("clientToken").and_then(|v| v.as_str());

    let state = match crate::state::State::get().await {
        Ok(state) => state,
        Err(_) => return service_unavailable(),
    };
    let accounts = match load_offline_accounts(&state.pool).await {
        Ok(accounts) => accounts,
        Err(_) => return service_unavailable(),
    };

    let Some(account) = accounts
        .iter()
        .find(|account| account.access_token == access_token)
    else {
        return HttpResponse::json(
            403,
            json!({"error": "ForbiddenOperationException", "errorMessage": "Invalid token."}),
        );
    };

    auth_response(account, client_token)
}

async fn validate(body: &[u8]) -> HttpResponse {
    let value: Value = match serde_json::from_slice(body) {
        Ok(value) => value,
        Err(_) => return HttpResponse::no_content(),
    };
    let access_token = value
        .get("accessToken")
        .and_then(|v| v.as_str())
        .unwrap_or("");

    let Ok(state) = crate::state::State::get().await else {
        return service_unavailable();
    };
    let Ok(accounts) = load_offline_accounts(&state.pool).await else {
        return service_unavailable();
    };

    if accounts
        .iter()
        .any(|account| account.access_token == access_token)
    {
        HttpResponse::no_content()
    } else {
        HttpResponse::json(
            403,
            json!({"error": "ForbiddenOperationException", "errorMessage": "Invalid token."}),
        )
    }
}

async fn profile_response(uuid_part: &str, base_url: &str) -> HttpResponse {
    let uuid = match Uuid::parse_str(uuid_part) {
        Ok(uuid) => uuid,
        Err(_) => {
            return HttpResponse::json(
                400,
                json!({"error": "InvalidRequest", "errorMessage": "bad UUID"}),
            );
        }
    };

    let state = match crate::state::State::get().await {
        Ok(state) => state,
        Err(_) => return service_unavailable(),
    };
    let accounts = match load_offline_accounts(&state.pool).await {
        Ok(accounts) => accounts,
        Err(_) => return service_unavailable(),
    };

    let Some(account) = accounts.into_iter().find(|account| account.id == uuid)
    else {
        return HttpResponse::no_content();
    };

    match profile_with_textures(&state.pool, &account, base_url).await {
        Ok(profile) => HttpResponse::json(200, profile),
        Err(_) => service_unavailable(),
    }
}

async fn has_joined_response(path: &str, base_url: &str) -> HttpResponse {
    let Some(username) = query_value(path, "username") else {
        return HttpResponse::no_content();
    };

    let state = match crate::state::State::get().await {
        Ok(state) => state,
        Err(_) => return service_unavailable(),
    };
    let accounts = match load_offline_accounts(&state.pool).await {
        Ok(accounts) => accounts,
        Err(_) => return service_unavailable(),
    };

    let Some(account) = accounts
        .into_iter()
        .find(|account| account.name.eq_ignore_ascii_case(username))
    else {
        return HttpResponse::no_content();
    };

    match profile_with_textures(&state.pool, &account, base_url).await {
        Ok(profile) => HttpResponse::json(200, profile),
        Err(_) => service_unavailable(),
    }
}

async fn join_response(body: &[u8]) -> HttpResponse {
    let value: Value = match serde_json::from_slice(body) {
        Ok(value) => value,
        Err(_) => {
            return HttpResponse::json(
                400,
                json!({"error": "InvalidRequest", "errorMessage": "bad JSON"}),
            );
        }
    };

    let access_token = value
        .get("accessToken")
        .and_then(|v| v.as_str())
        .unwrap_or("");

    let Ok(state) = crate::state::State::get().await else {
        return service_unavailable();
    };
    let Ok(accounts) = load_offline_accounts(&state.pool).await else {
        return service_unavailable();
    };

    if accounts
        .iter()
        .any(|account| account.access_token == access_token)
    {
        HttpResponse::no_content()
    } else {
        HttpResponse::json(
            403,
            json!({"error": "ForbiddenOperationException", "errorMessage": "Invalid token."}),
        )
    }
}

async fn minecraft_profile_response(_body: &[u8]) -> HttpResponse {
    HttpResponse::json(
        404,
        json!({"error": "NotFound", "errorMessage": "unknown endpoint"}),
    )
}

async fn profile_with_textures(
    pool: &SqlitePool,
    account: &OfflineAccount,
    base_url: &str,
) -> crate::Result<Value> {
    let texture_key = account.skin_key.as_deref().filter(|key| !key.is_empty());
    let variant = account.variant();
    let slim = matches!(variant, MinecraftSkinVariant::Slim);

    let skin_url = match texture_key {
        Some(key) => {
            let exists =
                CustomMinecraftSkin::get_by_texture(account.id, key, pool)
                    .await?
                    .is_some();
            exists.then(|| format!("{base_url}texture/{key}"))
        }
        None => None,
    };

    let mut properties = Vec::new();
    if let Some(url) = skin_url {
        let textures_value = json!({
            "timestamp": chrono::Utc::now().timestamp_millis(),
            "profileId": account.id.simple().to_string(),
            "profileName": account.name,
            "textures": {
                "SKIN": {
                    "url": url,
                    "metadata": {
                        "model": if slim { "slim" } else { "default" }
                    }
                }
            }
        });
        let encoded = base64::engine::general_purpose::STANDARD
            .encode(textures_value.to_string().as_bytes());
        let signature = sign_property_value(&encoded);
        properties.push(json!({
            "name": "textures",
            "value": encoded,
            "signature": signature
        }));
    }

    Ok(json!({
        "id": account.id.simple().to_string(),
        "name": account.name,
        "properties": properties
    }))
}

async fn texture_response(key: &str) -> HttpResponse {
    let state = match crate::state::State::get().await {
        Ok(state) => state,
        Err(_) => return service_unavailable(),
    };

    let row: Option<(Vec<u8>,)> =
        sqlx::query_as("SELECT texture FROM custom_minecraft_skin_textures WHERE texture_key = ?")
            .bind(key)
            .fetch_optional(&state.pool)
            .await
            .unwrap_or(None);

    match row {
        Some((texture,)) => HttpResponse::png(200, texture),
        None => HttpResponse::json(
            404,
            json!({"error": "NotFound", "errorMessage": "no texture"}),
        ),
    }
}

fn service_unavailable() -> HttpResponse {
    HttpResponse::json(
        503,
        json!({"error": "ServiceUnavailable", "errorMessage": "launcher not ready"}),
    )
}

fn hex_encode(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Signs a profile property value with RSA PKCS#1 v1.5 SHA-1 (`SHA1withRSA`).
fn sign_property_value(value: &str) -> String {
    const SHA1_DIGEST_INFO_PREFIX: [u8; 15] = [
        0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2b, 0x0e, 0x03, 0x02, 0x1a, 0x05,
        0x00, 0x04, 0x14,
    ];
    const KEY_SIZE: usize = 256;

    use sha1::{Digest, Sha1};

    let digest = Sha1::digest(value.as_bytes());
    let mut digest_info =
        Vec::with_capacity(SHA1_DIGEST_INFO_PREFIX.len() + digest.len());
    digest_info.extend_from_slice(&SHA1_DIGEST_INFO_PREFIX);
    digest_info.extend_from_slice(&digest);

    let mut encoded_message = Vec::with_capacity(KEY_SIZE);
    encoded_message.push(0x00);
    encoded_message.push(0x01);
    encoded_message.resize(KEY_SIZE - digest_info.len() - 1, 0xff);
    encoded_message.push(0x00);
    encoded_message.extend_from_slice(&digest_info);

    let modulus = BigUint::parse_bytes(SIGNING_KEY_N.as_bytes(), 16)
        .expect("valid signing modulus");
    let private_exponent = BigUint::parse_bytes(SIGNING_KEY_D.as_bytes(), 16)
        .expect("valid signing exponent");
    let message = BigUint::from_bytes_be(&encoded_message);
    let signature = message.modpow(&private_exponent, &modulus);

    let mut signature_bytes = signature.to_bytes_be();
    if signature_bytes.len() < KEY_SIZE {
        let mut padded = vec![0u8; KEY_SIZE - signature_bytes.len()];
        padded.extend_from_slice(&signature_bytes);
        signature_bytes = padded;
    }

    base64::engine::general_purpose::STANDARD.encode(signature_bytes)
}

async fn respond(
    stream: &mut TcpStream,
    response: HttpResponse,
) -> crate::Result<()> {
    let reason = match response.status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        413 => "Payload Too Large",
        503 => "Service Unavailable",
        _ => "Error",
    };

    let header = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        response.status,
        reason,
        response.content_type,
        response.body.len()
    );

    stream.write_all(header.as_bytes()).await?;
    stream.write_all(&response.body).await?;
    stream.flush().await?;
    Ok(())
}
