use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager,
};

static OAUTH_GENERATION: AtomicU64 = AtomicU64::new(0);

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
            params.entry(percent_decode(k)).or_insert_with(|| percent_decode(v));
        }
    }
    params
}

fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn open_system_browser(url: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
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

fn focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn html_response(title: &str, message: &str, is_error: bool) -> String {
    let status = if is_error {
        "400 Bad Request"
    } else {
        "200 OK"
    };
    let accent = if is_error { "#dc2626" } else { "#1e2530" };
    let safe_title = escape_html(title);
    let safe_message = escape_html(message);
    let body = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>{safe_title}</title>\
        <style>body{{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;\
        background:#eef1f6;color:#1e2530;display:flex;align-items:center;justify-content:center;\
        min-height:100vh;margin:0;}}.card{{background:#fff;border:1px solid #e2e7ef;\
        border-radius:14px;padding:36px 40px;max-width:420px;text-align:center;\
        box-shadow:0 8px 24px -16px rgba(15,23,42,.2);}}h1{{font-size:20px;letter-spacing:.18em;\
        margin:0 0 12px;color:{accent};}}p{{font-size:14px;color:#5a6577;line-height:1.5;margin:0;}}</style>\
        </head><body><div class=\"card\"><h1>{safe_title}</h1><p>{safe_message}</p></div></body></html>"
    );
    format!(
        "HTTP/1.1 {status}\r\n\
        Content-Type: text/html; charset=utf-8\r\n\
        Content-Length: {}\r\n\
        X-Content-Type-Options: nosniff\r\n\
        Cache-Control: no-store\r\n\
        Referrer-Policy: no-referrer\r\n\
        Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\n\
        Connection: close\r\n\r\n{}",
        body.len(),
        body
    )
}

/// Validates loopback query params in canonical order: error -> state -> code.
fn validate_callback_params(
    params: &HashMap<String, String>,
    expected_state: &str,
) -> Result<String, (String, String)> {
    if let Some(err) = params.get("error") {
        let msg = params
            .get("error_description")
            .cloned()
            .unwrap_or_else(|| err.clone());
        return Err(("SIGN-IN CANCELLED".to_string(), msg));
    }

    let returned_state = params.get("state").map(String::as_str).unwrap_or("");
    if !constant_time_eq(returned_state, expected_state) {
        return Err((
            "SECURITY CHECK FAILED".to_string(),
            "OAuth state mismatch. Please retry signing in from Protask.".to_string(),
        ));
    }

    match params.get("code") {
        Some(c) if !c.is_empty() => Ok(c.clone()),
        _ => Err((
            "SIGN-IN INCOMPLETE".to_string(),
            "No authorization code was returned. Please try again in Protask.".to_string(),
        )),
    }
}

fn is_callback_state_match(params: &HashMap<String, String>, expected_state: &str) -> bool {
    params
        .get("state")
        .map(|s| constant_time_eq(s, expected_state))
        .unwrap_or(false)
}

#[tauri::command]
async fn google_oauth_loopback(
    app: AppHandle,
    client_id: String,
    scope: String,
    code_challenge: String,
    state: String,
) -> Result<OAuthCallbackResult, String> {
    let generation = OAUTH_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;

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
            if OAUTH_GENERATION.load(Ordering::SeqCst) != generation {
                return Err("Google sign-in was superseded by a newer attempt.".to_string());
            }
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
                    let mut parts = first_line.split_whitespace();
                    let method = parts.next().unwrap_or("");
                    let target = parts.next().unwrap_or("/");
                    let path = target.split_once('?').map(|(p, _)| p).unwrap_or(target);

                    if method != "GET" {
                        let _ = stream.write_all(b"HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\n\r\n");
                        let _ = stream.flush();
                        continue;
                    }
                    if path.starts_with("/favicon") {
                        let _ = stream.write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
                        let _ = stream.flush();
                        continue;
                    }
                    if path != "/" {
                        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
                        let _ = stream.flush();
                        continue;
                    }

                    let params = parse_query_params(target);
                    if !is_callback_state_match(&params, &state) {
                        let resp = html_response(
                            "INVALID REQUEST",
                            "Ignoring unexpected request. Please finish signing in from your browser.",
                            true,
                        );
                        let _ = stream.write_all(resp.as_bytes());
                        let _ = stream.flush();
                        continue;
                    }

                    match validate_callback_params(&params, &state) {
                        Ok(code) => {
                            let resp = html_response(
                                "PROTASK CONNECTED",
                                "You are signed in with Google Drive sync. You can close this tab and return to Protask.",
                                false,
                            );
                            let _ = stream.write_all(resp.as_bytes());
                            let _ = stream.flush();
                            return Ok(OAuthCallbackResult { code, redirect_uri });
                        }
                        Err((title, msg)) => {
                            let resp = html_response(&title, &msg, true);
                            let _ = stream.write_all(resp.as_bytes());
                            let _ = stream.flush();
                            return Err(msg);
                        }
                    }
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

    focus_main_window(&app);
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
                    "show" => focus_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Protask");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_html_in_responses() {
        let resp = html_response("ERR", "<script>alert(1)</script>", true);
        assert!(resp.starts_with("HTTP/1.1 400 Bad Request"));
        assert!(resp.contains("X-Content-Type-Options: nosniff"));
        assert!(resp.contains("Cache-Control: no-store"));
        assert!(resp.contains("Referrer-Policy: no-referrer"));
        assert!(resp.contains("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'"));
        assert!(!resp.contains("<script>"));
        assert!(resp.contains("&lt;script&gt;alert(1)&lt;/script&gt;"));
    }

    #[test]
    fn constant_time_state_match_handles_mismatch() {
        let mut params = HashMap::new();
        assert!(!is_callback_state_match(&params, "expected"));
        params.insert("state".to_string(), "wrong".to_string());
        assert!(!is_callback_state_match(&params, "expected"));
        params.insert("state".to_string(), "expected".to_string());
        assert!(is_callback_state_match(&params, "expected"));
    }

    #[test]
    fn validates_callback_params_in_canonical_order() {
        let mut params = HashMap::new();
        params.insert("state".to_string(), "wrong".to_string());
        let err = validate_callback_params(&params, "expected").unwrap_err();
        assert!(err.1.contains("state mismatch"));

        params.insert("state".to_string(), "expected".to_string());
        let err = validate_callback_params(&params, "expected").unwrap_err();
        assert!(err.1.contains("No authorization code"));

        params.insert("code".to_string(), "xyz".to_string());
        assert_eq!(validate_callback_params(&params, "expected").unwrap(), "xyz");
    }
}
