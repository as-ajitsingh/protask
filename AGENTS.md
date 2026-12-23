# AGENTS.md — Protask Repository Guide

Protask is an offline-first, zero-backend task manager targeting **Web / PWA**, **Desktop (Tauri v2)**, and **Mobile (Capacitor 7 Android)**.

## Verification Commands

Run the full web/TS verification gate before finishing any code change:

```bash
pnpm check          # Runs typecheck, Biome lint, Vitest suite, and Vite production build
```

Individual commands:

```bash
pnpm typecheck      # tsc --noEmit (strict mode)
pnpm lint           # biome lint src
pnpm format         # biome format --write src
pnpm test           # vitest run (all *.test.ts and *.test.tsx)
pnpm build          # tsc -b && vite build (outputs dist/)
```

Native target checks:

```bash
# Desktop (Rust / Tauri v2) — required when editing src-tauri/
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings

# Mobile (Capacitor 7 Android) — required when web assets or mobile plugins change
pnpm build && pnpm cap:sync
```

## Architecture & Boundaries

* **Domain & Defaults:** Canonical data models live in `src/types/domain.ts` (`SCHEMA_VERSION`, `Task`, `CalendarBucket`, `Tag`, `AppSettings`, `DriveSnapshot`). Defaults and shortcut/priority maps live in `src/lib/defaults.ts`.
* **Local Persistence (`src/db/`):** Dexie IndexedDB schema (`database.ts`) and repository mutations (`repository.ts`). Records use soft-delete tombstones (`deletedAt`) and ISO timestamps (`updatedAt`) for Last-Write-Wins merging. Keep `SCHEMA_VERSION` and Dexie store versions backward-compatible.
* **Sync Engine (`src/lib/sync/`):** `merge.ts` handles LWW + tombstone merging; `driveClient.ts` talks to Google Drive (`drive.file` scope); `syncEngine.ts` coordinates sync via injectable `SyncEngineDeps` (`store`, `remote`, `env`) so sync logic stays testable in Node.
* **Workspace Lifecycle (`src/lib/workspaceSession.ts`):** Bootstrapping, backup recovery, widget bridge reconciliation, and local-change mirroring are orchestrated via `WorkspaceSessionDeps`. Keep `src/App.tsx` focused on UI state and rendering rather than adding raw sync/native orchestration directly in components.
* **Auth & Desktop Loopback:** OAuth 2.0 PKCE adapters live in `src/lib/auth/googleAuth.ts`. Desktop OAuth uses the Rust loopback TCP listener in `src-tauri/src/lib.rs`. If external API origins change, update the CSP in `src-tauri/tauri.conf.json`.
* **Android Widget Contract:** `src/lib/mobile/nativeBridge.ts` shares JSON payloads, action types, and Preferences keys with the Kotlin widget implementation in `android/app/src/main/java/com/protask/app/` (`WidgetStore.kt`, `ProtaskWidgetPlugin.kt`, `ProtaskWidgetProvider.kt`, `ProtaskWidgetService.kt`, `ProtaskWidgetConfigureActivity.kt`). Keep TS and Kotlin contracts in sync when modifying widget data or actions.

## Testing Conventions

* **Pure logic & sync/session tests (`src/lib/**/*.test.ts`):** Run in Vitest `node` environment using dependency injection.
* **IndexedDB repository tests (`src/db/*.test.ts`):** Run in Vitest `node` environment with `fake-indexeddb/auto`.
* **UI component tests (`src/components/*.test.tsx`):** Include `// @vitest-environment jsdom` at the top of the file and use `@testing-library/react` + `@testing-library/jest-dom/vitest`.
* **Mock external boundaries:** Never hit live Google Drive/OAuth endpoints in unit tests.

## Repo Hygiene

* Never commit `.env` (document new variables in `.env.example`), `dist/`, `src-tauri/target/`, or `android/app/src/main/assets/public/`.
* Keep `pnpm-workspace.yaml` valid (no unresolved `allowBuilds` prompts).

## Configuring Google Drive Sync (User's Own Google Account)

Protask has zero backend and syncs directly to the user's Google Drive (`Protask/protask-data.json`, plus rolling snapshots in `Protask/backups/`) using `openid`, `email`, `profile`, and the non-sensitive `https://www.googleapis.com/auth/drive.file` scope. When helping a user connect their own Google account, guide them through (or verify) these exact steps:

1. **Google Cloud Console setup:**
   * Create/select a project and enable **Google Drive API**.
   * Configure the **OAuth consent screen** (typically **External** in **Testing** mode), add scopes `openid`, `email`, `profile`, and `https://www.googleapis.com/auth/drive.file`, and add the user's Google account email under **Test users** (required while the app is unpublished).
2. **Create OAuth 2.0 Client IDs & populate `.env` (copy from `.env.example`):**
   * **Web / PWA (`VITE_GOOGLE_CLIENT_ID_WEB`):** Create a **Web application** client ID. Add Authorized JavaScript origins (`http://localhost:5173` for `pnpm dev`, plus any production HTTPS origin). Uses Google Identity Services (`src/lib/auth/googleAuth.ts`).
   * **Desktop / Tauri (`VITE_GOOGLE_CLIENT_ID_DESKTOP`, optional `VITE_GOOGLE_CLIENT_SECRET_DESKTOP`):** Create a **Desktop app** client ID. Uses PKCE via the Rust loopback listener (`google_oauth_loopback` in `src-tauri/src/lib.rs`, redirect URI `http://127.0.0.1`). Set `VITE_GOOGLE_CLIENT_SECRET_DESKTOP` if Google's token endpoint requires it for that Desktop client.
   * **Mobile / Capacitor (`VITE_GOOGLE_CLIENT_ID_ANDROID`, `VITE_GOOGLE_CLIENT_ID_IOS`):** Create **Android** (package `com.protask.app` + debug/release SHA-1) and/or **iOS** (bundle ID `com.protask.app`) client IDs. Uses PKCE deep-link redirect `com.googleusercontent.apps.<clientPrefix>:/oauth2redirect`. Note that `android/app/build.gradle` reads `VITE_GOOGLE_CLIENT_ID_ANDROID` from root `.env` at Gradle build time to populate `googleOAuthScheme` in `android/app/src/main/AndroidManifest.xml`.
3. **Rebuild / restart after `.env` changes:**
   * Vite inlines `VITE_*` variables at build/dev-server startup. Restart `pnpm dev` / `pnpm tauri:dev`, or run `pnpm build && pnpm cap:sync` (and rebuild Android/Tauri binaries) after editing `.env`.
   * Agents must never print, expose, or commit `.env` contents.

