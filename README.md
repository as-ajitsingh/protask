# PROTASK

A smart, lighthearted cross-platform task manager built with **React + TypeScript + Vite + Tailwind CSS + Radix UI**. Works 100% offline-first in IndexedDB and syncs directly to the user's **Google Drive** (`Protask/protask-data.json`) with **zero backend**.

## Features
- **Zero-backend Google Drive sync** using the non-sensitive `drive.file` scope, per-record Last-Write-Wins (LWW) merging with soft-delete tombstones, and rolling backups in `Protask/backups/`
- **Local-First mode** works immediately offline without signing in
- **Rich Tasks**: title, description, multiple calendars & tags, date/time, customizable Size → duration mapping (`S`/`M`/`L`/`XL`), priority levels, subtasks/checklists, and recurring tasks (daily/weekly/monthly)
- **Views**: List, Grid, and Day/Week Time-Block Calendar views, search, `Today`/`Week`/`All` filters, paged or infinite list mode
- **Settings**: Light/Dark/System theme, Comfortable/Compact density, Size durations, date/time format, start of week, Sync/Backup restore, JSON export/import, reset, local notifications, and customizable keyboard shortcuts
- **Cross-platform targets**:
  - Web / installable PWA (`vite-plugin-pwa`)
  - Desktop installers via **Tauri v2** (macOS `.dmg`, Windows `.msi`/`.exe`, Linux `.AppImage`/`.deb`)
  - Mobile apps via **Capacitor 7** (Android `.apk`/`.aab`, iOS Xcode project)

## Download (Showcase Builds)
Prebuilt **macOS Universal `.dmg`**, **Windows NSIS `.exe`**, and **Android `.apk`** showcase builds are published on [GitHub Releases](https://github.com/as-ajitsingh/protask/releases) via `.github/workflows/release.yml` when a `v*` tag is pushed.

- Showcase builds run in **local-first mode** with no bundled Google OAuth keys (Google sign-in is hidden automatically).
- Want multi-device Google Drive sync? Follow the [Google Drive setup guide](https://projects.ajitsingh.me/protask/faq.html#google-drive-setup) and build with your own `.env`.
- **macOS (unsigned DMG)**: Right-click **Protask.app → Open**, or run `xattr -cr /Applications/Protask.app`.
- **Windows (unsigned EXE)**: Click **More info → Run anyway** if SmartScreen prompts.
- **Android (debug APK)**: Allow **Install unknown apps** when prompted.

## Quick Start (Web / PWA)
```bash
pnpm install
pnpm dev
```
Build for production (static bundle in `dist/`):
```bash
pnpm build
pnpm test
```

## Google Cloud OAuth Setup (Drive Sync)
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. Enable **Google Drive API**.
3. Configure the **OAuth consent screen** with scope `https://www.googleapis.com/auth/drive.file` (non-sensitive).
4. Create OAuth 2.0 Client IDs:
   - **Web application**: add `http://localhost:5173` and your production URL as Authorized JavaScript origins.
   - **Desktop app** (for Tauri).
   - **iOS / Android** (for Capacitor, bundle ID `com.protask.app`).
5. Copy `.env.example` to `.env` and fill in your Client IDs.

> **Note:** On Tauri and Capacitor native builds, Google OAuth 2.0 Authorization Code + PKCE helper (`buildNativeAuthUrl` in `src/lib/auth/googleAuth.ts`) is ready to hook up to your deep-link / localhost loopback listener.

## Building Native Apps

### Desktop (Tauri v2)
Requires [Rust](https://rustup.rs/) and platform prerequisites.
Generate icons from `public/icons/icon.svg` once Rust/Tauri CLI is installed:
```bash
pnpm tauri icon public/icons/icon.svg
pnpm tauri build
```

### Mobile (Capacitor 7)
```bash
pnpm build
# Add native platforms once
pnpm add @capacitor/android @capacitor/ios
pnpm exec cap add android
pnpm exec cap add ios
pnpm cap:sync
```
- **Android**: run `pnpm cap:android` (requires Android Studio + SDK).
- **iOS**: run `pnpm cap:ios` (requires macOS + Xcode).

## Architecture Notes
- **Bundle ID**: `com.protask.app`
- **Local DB**: IndexedDB via Dexie (`src/db/database.ts`, `src/db/repository.ts`)
- **Sync Engine**: `src/lib/sync/merge.ts` (LWW + tombstones), `driveClient.ts`, `syncEngine.ts`
- **Future Google Calendar Sync**: Calendar and Task records already reserve optional `externalCalendarId` / `externalEventId` fields.

## Deployment & Security Headers (Web / PWA)
- Never set `VITE_GOOGLE_CLIENT_SECRET_DESKTOP` in Web/PWA CI environments (Vite also strips it automatically whenever `TAURI_ENV_PLATFORM` is unset).
- Recommended `Content-Security-Policy` response header when self-hosting `dist/`:
  ```text
  default-src 'self'; script-src 'self' https://accounts.google.com; connect-src 'self' https://www.googleapis.com https://accounts.google.com https://oauth2.googleapis.com; img-src 'self' data: https://lh3.googleusercontent.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-src https://accounts.google.com
  ```
