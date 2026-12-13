# Tauri application instructions

This directory is the primary, standalone Tauri 2, React, and Vite application.
Its frontend, Rust workspace, assets, dependencies, lock files, build settings,
and runtime configuration belong only to this application. Do not depend on
files from `legacy-app/` or import that application's settings.

Run frontend and Tauri commands from this directory. Run Rust workspace tests
with `cargo test --workspace --manifest-path src-tauri/Cargo.toml`. See this directory's
README for prerequisites, development commands, testing, architecture, and data
locations.

The root `AGENTS.md` applies as repository-wide guidance. Keep this file and
the Tauri README accurate when its architecture or development commands change.

## Frontend architecture

The interface runs in the Tauri webview.

- `src/bridge/transport.ts` defines the single backend seam: named commands
  with JSON arguments plus named events with JSON payloads, implemented over
  the Tauri runtime.
- `src/bridge/ipc.ts` is the only module the rest of the interface imports for
  backend access; it never calls a transport directly.
- Feature code imports the Tauri plugin it needs
  (`@tauri-apps/plugin-clipboard-manager`, `@tauri-apps/plugin-dialog`,
  `@tauri-apps/plugin-opener`) directly; no abstraction layer sits between the
  interface and the plugin.
- Secrets never travel through a settings document. The credential vault keeps
  metadata in the `credentials` key and the secret behind
  `credentials::secret::SecretStore`, so a command that returns a snapshot can
  never leak a password. See `docs/credentials.md`.
- Backend command bodies belong in `crates/augur-service`: plain functions
  over `AppState`. A `#[tauri::command]` in `src-tauri/src/` is a thin wrapper
  and nothing else; keep the logic and its tests in the service crate.
