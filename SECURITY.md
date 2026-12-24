# Security Policy

Protask is an offline-first, zero-backend task manager. User data is stored locally on device (IndexedDB / Android Preferences mirror for widgets) and, when opted in, synced directly to the user's own Google Drive using the non-sensitive `https://www.googleapis.com/auth/drive.file` scope.

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, use GitHub's private vulnerability reporting on this repository (**Security → Report a vulnerability**). Include:

- A clear description of the issue and affected target (Web/PWA, Desktop/Tauri, or Android/Capacitor)
- Steps to reproduce or a proof of concept
- Potential impact and any suggested remediation

We will acknowledge reports as quickly as possible and coordinate a fix before public disclosure.

## Scope Notes

- Never commit `.env`, OAuth client secrets, keystores (`*.jks`, `*.keystore`), or built web assets containing inlined `VITE_*` variables.
- For self-hosted Web/PWA builds, do **not** set `VITE_GOOGLE_CLIENT_SECRET_DESKTOP` in the web build environment.
