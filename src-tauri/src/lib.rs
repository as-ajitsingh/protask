use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::process::Command;
use std::time::{Duration, Instant};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager,
};

#[derive(Serialize)]
struct OAuthCallbackResult {
    code: String,
    redirect_uri: String,
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => {
                out.push_str(&format!("%{:02X}", byte));
            }
        }
    }
    out
}

fn percent_decode(input: &str) -> String {
    let mut out = Vec::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn parse_query_params(request_target: &str) -> HashMap<String, String> {
    let mut params = HashMap::new();
    let query = match request_target.split_once('?') {
        Some((_, q)) => q.split('#').next().unwrap_or(q),
        None => return params,
    };
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        if let Some((k, v)) = pair.split_once('=') {
            params.insert(percent_decode(k), percent_decode(v));
        }
    }
    params
}

fn open_system_browser(url: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        // Prefer Google Chrome when it is actively running so sign-in reuses the
        // user's active session; otherwise fall back to the macOS default browser.
        let chrome_running = Command::new("pgrep")
            .args(["-x", "Google Chrome"])
            .output()
            .map(|out| out.status.success())
            .unwrap_or(false);

        if chrome_running {
            let opened = Command::new("open")
                .args(["-a", "Google Chrome", url])
                .spawn();
            if opened.is_ok() {
                return Ok(());
            }
        }

        Command::new("open")
            .arg(url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {}", e))?;
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url])
            .spawn()
            .map_err(|e| format!("Failed to open browser: {}", e))?;
    }
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {}", e))?;
    }
    Ok(())
}

fn html_response(title: &str, message: &str, is_error: bool) -> String {
    let accent = if is_error { "#dc2626" } else { "#1e2530" };
    let body = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>{title}</title>\
        <style>body{{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;\
        background:#eef1f6;color:#1e2530;display:flex;align-items:center;justify-content:center;\
        min-height:100vh;margin:0;}}.card{{background:#fff;border:1px solid #e2e7ef;\
        border-radius:14px;padding:36px 40px;max-width:420px;text-align:center;\
        box-shadow:0 8px 24px -16px rgba(15,23,42,.2);}}h1{{font-size:20px;letter-spacing:.18em;\
        margin:0 0 12px;color:{accent};}}p{{font-size:14px;color:#5a6577;line-height:1.5;margin:0;}}</style>\
        </head><body><div class=\"card\"><h1>{title}</h1><p>{message}</p></div></body></html>"
    );
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    )
}

#[tauri::command]
async fn google_oauth_loopback(
    app: AppHandle,
    client_id: String,
    scope: String,
    code_challenge: String,
    state: String,
) -> Result<OAuthCallbackResult, String> {
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<OAuthCallbackResult, String> {
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("Failed to start local OAuth listener: {}", e))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("Failed to read local listener port: {}", e))?
            .port();
        listener
            .set_nonblocking(true)
            .map_err(|e| format!("Failed to configure listener: {}", e))?;

        let redirect_uri = format!("http://127.0.0.1:{}", port);
        let auth_url = format!(
            "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&code_challenge={}&code_challenge_method=S256&access_type=offline&prompt=consent&state={}",
            percent_encode(&client_id),
            percent_encode(&redirect_uri),
            percent_encode(&scope),
            percent_encode(&code_challenge),
            percent_encode(&state),
        );

        open_system_browser(&auth_url)?;

        let deadline = Instant::now() + Duration::from_secs(180);
        loop {
            if Instant::now() > deadline {
                return Err("Google sign-in timed out after 3 minutes.".to_string());
            }

            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let mut buf = [0u8; 8192];
                    let n = match stream.read(&mut buf) {
                        Ok(n) if n > 0 => n,
                        _ => continue,
                    };
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let first_line = req.lines().next().unwrap_or("");
                    let target = first_line.split_whitespace().nth(1).unwrap_or("/");

                    // Ignore browser favicon or unrelated probes
                    if target.starts_with("/favicon") {
                        let _ = stream.write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
                        let _ = stream.flush();
                        continue;
                    }

                    let params = parse_query_params(target);
                    if let Some(err) = params.get("error") {
                        let msg = params
                            .get("error_description")
                            .cloned()
                            .unwrap_or_else(|| err.clone());
                        let resp = html_response("SIGN-IN CANCELLED", &msg, true);
                        let _ = stream.write_all(resp.as_bytes());
                        let _ = stream.flush();
                        return Err(format!("Google sign-in failed: {}", msg));
                    }

                    let returned_state = params.get("state").cloned().unwrap_or_default();
                    let code = match params.get("code") {
                        Some(c) if !c.is_empty() => c.clone(),
                        _ => {
                            let resp = html_response(
                                "SIGN-IN INCOMPLETE",
                                "No authorization code was returned. Please try again in Protask.",
                                true,
                            );
                            let _ = stream.write_all(resp.as_bytes());
                            let _ = stream.flush();
                            continue;
                        }
                    };

                    if returned_state != state {
                        let resp = html_response(
                            "SECURITY CHECK FAILED",
                            "OAuth state mismatch. Please retry signing in from Protask.",
                            true,
                        );
                        let _ = stream.write_all(resp.as_bytes());
                        let _ = stream.flush();
                        return Err("OAuth state mismatch detected. Please try again.".to_string());
                    }

                    let resp = html_response(
                        "PROTASK CONNECTED",
                        "You are signed in with Google Drive sync. You can close this tab and return to Protask.",
                        false,
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    let _ = stream.flush();

                    return Ok(OAuthCallbackResult { code, redirect_uri });
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(120));
                }
                Err(e) => {
                    return Err(format!("OAuth listener error: {}", e));
                }
            }
        }
    })
    .await
    .map_err(|e| format!("OAuth task panicked: {}", e))?;

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }

    result
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![google_oauth_loopback])
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Show Protask", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            let _tray = TrayIconBuilder::new()
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Protask");
}
