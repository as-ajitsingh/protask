# Contributing to Protask

Thanks for helping improve Protask!

## Getting Started

```bash
pnpm install
cp .env.example .env   # Optional: only needed for Google Drive sync
pnpm dev
```

Local mode works 100% offline without configuring Google OAuth credentials.

## Verification Before Opening a PR

Run the full web/TypeScript check:

```bash
pnpm check   # typecheck, Biome lint, Vitest suite, and Vite production build
```

When changing native targets:

- **Desktop (`src-tauri/`):**
  ```bash
  cargo test --manifest-path src-tauri/Cargo.toml
  cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
  ```
- **Mobile (Android / Capacitor):**
  ```bash
  pnpm build && pnpm cap:sync
  ```

## Architecture & Conventions

See [AGENTS.md](./AGENTS.md) for module boundaries, testing conventions, Google OAuth setup, and the TypeScript ↔ Kotlin Android widget contract.

## Pull Request Hygiene

- Keep PRs focused and include tests for behavior changes.
- Never commit `.env`, `dist/`, `src-tauri/target/`, `android/app/src/main/assets/public/`, keystores, or personal screenshots.
- Document any new environment variables in `.env.example`.
