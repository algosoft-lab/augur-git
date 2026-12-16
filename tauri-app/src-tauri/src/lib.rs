//! Augur Git Tauri application entry point.
//!
//! The process can start as the desktop application with no arguments, or as a
//! second launch forwarding repository paths that are already open in a
//! running instance. Both share one command-line parser and one
//! single-instance lock, so a second launch never produces a second window.

use tauri::{Listener, Manager, RunEvent, WindowEvent};
use tauri_plugin_window_state::StateFlags;

pub mod askpass;
pub mod auto_refresh;
#[cfg(unix)]
mod cli_shell;
pub mod commands;
pub mod credentials;
pub mod drag_drop;
pub mod events;
pub mod fonts;
pub mod git_args;
pub mod menu;
pub mod persistence;
pub mod repo;
pub mod sink;
pub mod state;
pub mod updates;
pub mod webview_reload;

use augur_core::build_info;
use augur_core::cli::{self, CliInvocation};
use augur_core::i18n;

use crate::state::AppState;

/// Build and run the application with the paths a launch requested.
pub fn run(invocation: CliInvocation, forwarded: bool) {
    #[cfg(windows)]
    let startup_gate = augur_core::cli_install::acquire_startup_gate().unwrap_or_else(|error| {
        record_startup_gate_failure(&error);
        std::process::exit(1);
    });

    let builder = install_window_hooks(tauri::Builder::default())
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            handle_second_launch(app, &args, &cwd);
        }))
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                // Saved decorations from older builds must not override each window's configuration.
                .with_state_flags(StateFlags::all() & !StateFlags::DECORATIONS)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(log_plugin())
        .invoke_handler(tauri::generate_handler![
            commands::agent_prompt::generate_agent_prompt,
            commands::cli::get_cli_status,
            commands::cli::install_cli,
            commands::cli::uninstall_cli,
            commands::git_config::read_git_config,
            commands::git_config::write_git_config,
            commands::git_config::probe_commit_identity,
            commands::lfs::lfs_snapshot,
            commands::lfs::lfs_environment,
            commands::lfs::lfs_initialize,
            commands::lfs::lfs_fetch,
            commands::lfs::lfs_fsck,
            commands::lfs::lfs_cancel,
            commands::lfs::lfs_download_file,
            commands::lfs::lfs_track,
            commands::lfs::lfs_untrack,
            commands::lfs::lfs_locks,
            commands::lfs::lfs_lock,
            commands::lfs::lfs_unlock,
            commands::lfs::lfs_cache_preview,
            commands::lfs::lfs_prune,
            commands::lfs::lfs_update_preferences,
            commands::clone::lfs_clone,
            commands::clone::cancel_lfs_clone,
            commands::lfs::lfs_credential_response,
            commands::credentials::credential_snapshot,
            commands::credentials::update_credential_settings,
            commands::credentials::save_credential,
            commands::credentials::delete_credential,
            commands::credentials::credential_login_response,
            commands::credentials::import_git_credentials,
            commands::credentials::credential_lookup,
            commands::credentials::test_credential,
            commands::credentials::repo_credential_snapshot,
            commands::credentials::save_repo_credential_config,
            commands::credentials::verify_repo_credential,
            commands::credentials::test_repo_remote_credential,
            commands::repo::bootstrap,
            commands::repo::open_repository,
            commands::repo::close_repository,
            commands::repo::refresh_repository,
            commands::repo::set_log_scope,
            commands::repo::load_more_log_page,
            commands::repo::select_commit,
            commands::repo::request_commit_message,
            commands::repo::load_commit_file_diff,
            commands::repo::load_working_tree_diff,
            commands::repo::load_image_preview,
            commands::repo::working_tree_operation,
            commands::repo::run_action,
            commands::repo::checkout,
            commands::repo::start_compare,
            commands::repo::cancel_compare,
            commands::repo::export_patch,
            commands::repo::probe_merge,
            commands::repo::probe_rebase,
            commands::repo::preview_reset,
            commands::repo::read_commit_message,
            commands::repo::set_graph_history,
            commands::repo::graph_layout,
            commands::repo::column_visibility,
            commands::app::theme_options,
            commands::app::list_font_families,
            commands::app::list_wsl_distros,
            commands::app::probe_wsl_repository,
            commands::app::update_settings,
            commands::app::set_lfs_download_preferences,
            commands::app::set_language,
            commands::app::set_theme,
            commands::app::set_view,
            commands::app::set_auto_refresh_target,
            commands::app::set_typography,
            commands::app::set_commit_action,
            commands::app::set_diff_layout,
            commands::app::set_layout,
            commands::app::set_window_mode,
            commands::app::save_window_bounds,
            commands::app::set_workspace_tabs,
            commands::app::set_shortcut,
            commands::app::validate_shortcut,
            commands::app::flush_state,
            commands::app::open_compare_window,
            commands::app::close_compare_window,
            commands::app::focus_main_window,
            commands::app::request_open_paths,
            commands::app::take_pending_paths,
            commands::app::notify,
            commands::app::repository_summary,
            commands::app::current_config,
            updates::get_update_snapshot,
            updates::check_for_updates,
            updates::download_update,
            updates::install_update,
            updates::set_auto_check_updates,
            updates::dismiss_update_notice,
            webview_reload::reload_webview,
        ])
        .setup(move |app| {
            let handle = app.handle().clone();
            let pending = invocation.paths.clone();
            log::info!("[startup] setup entered with {} path(s)", pending.len());

            let stores = persistence::open_stores(&handle);
            let sink: std::sync::Arc<dyn augur_service::sink::EventSink> =
                std::sync::Arc::new(sink::TauriSink::new(handle.clone()));
            let state = AppState::new(
                sink.clone(),
                augur_service::state::ServiceStartup {
                    settings_store: stores.settings,
                    workspace_store: stores.workspace,
                    secrets: persistence::credential_secrets(&handle),
                    warnings: stores.warnings,
                },
            );
            let credentials = state.credentials();
            app.manage(state);
            match askpass::AskpassServer::start(sink, credentials) {
                Ok(server) => {
                    app.manage(server);
                }
                Err(error) => {
                    log::warn!("[git_askpass] HTTPS credential prompts are unavailable: {error}")
                }
            }
            let update_manager =
                updates::UpdateManager::new(handle.clone(), app.state::<AppState>().config());
            app.manage(update_manager.clone());
            update_manager.start();
            commands::app::restore_main_window(&handle, &app.state::<AppState>());
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(focused) = window.is_focused() {
                    app.state::<AppState>().set_main_window_focused(focused);
                }
            }
            log::info!(
                "[startup] state ready; store files: {:?}",
                app.state::<AppState>().persistence().store_paths()
            );
            install_menu_hooks(&handle);
            log::info!("[startup] hooks installed");
            if forwarded {
                // This process already lost the single-instance race; the
                // plugin forwards the paths and exits without ever building a
                // window. The handle is dropped on the next line.
                log::info!("[cli] paths forwarded to the running instance");
                return Ok(());
            }
            if !pending.is_empty() {
                // Replayed once the webview asks for them; a window that loads
                // late still receives the request.
                app.state::<AppState>().queue_paths(pending);
            }
            Ok(())
        })
        .build(tauri::generate_context!());

    let app = match builder {
        Ok(app) => app,
        Err(error) => {
            log::error!("[startup] failed to build the application: {error}");
            eprintln!("{}: failed to start: {error}", build_info::APP_NAME);
            std::process::exit(1);
        }
    };

    #[cfg(windows)]
    drop(startup_gate);

    app.run(|app_handle, event| match event {
        RunEvent::ExitRequested { .. } | RunEvent::Exit => {
            if let Some(state) = app_handle.try_state::<AppState>() {
                state.shutdown();
            }
        }
        RunEvent::WindowEvent {
            event: WindowEvent::Destroyed,
            ..
        } => {}
        _ => {}
    });
}

#[cfg(windows)]
fn record_startup_gate_failure(error: &str) {
    let message = format!("[startup] could not acquire the single-instance startup gate: {error}");
    log::error!("{message}");
    eprintln!("{}: {message}", augur_core::build_info::APP_NAME);

    // The normal logger is installed after the startup gate, so persist this
    // early failure directly to the same per-user log directory.
    if let Some(local_data) = std::env::var_os("LOCALAPPDATA") {
        let directory = std::path::PathBuf::from(local_data)
            .join(augur_core::build_info::APP_IDENTIFIER)
            .join("logs");
        if std::fs::create_dir_all(&directory).is_ok()
            && let Ok(mut file) = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(directory.join("startup.log"))
        {
            use std::io::Write;
            let _ = writeln!(file, "{message}");
        }
    }
}

/// A second launch parsed its own arguments; forward the paths to the running
/// instance and focus its window.
fn handle_second_launch(app: &tauri::AppHandle, args: &[String], cwd: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    let app = app.clone();
    let args = args
        .iter()
        .skip(1)
        .map(std::ffi::OsString::from)
        .collect::<Vec<_>>();
    let cwd = std::path::PathBuf::from(cwd);
    // Repository discovery invokes Git; it must not block the native event loop.
    tauri::async_runtime::spawn_blocking(move || match cli::parse_at(&args, &cwd) {
        cli::Parsed::Run(invocation) => {
            if let Some(state) = app.try_state::<AppState>() {
                let sink = state.sink().clone();
                augur_service::commands::app::deliver_open_paths(
                    app.state::<AppState>().inner(),
                    sink.as_ref(),
                    invocation.paths,
                );
            }
        }
        cli::Parsed::UsageError(error) => log::warn!("[cli] forwarded launch rejected: {error}"),
        _ => {}
    });
}

/// Rebuild the native menu when the language or shortcuts change, and forward
/// activations to the webview.
fn install_menu_hooks(app: &tauri::AppHandle) {
    let handle = app.clone();
    app.on_menu_event(move |app, event| {
        let id = event.id().0.as_str();
        // Reload actions run natively so a frozen webview can still recover.
        match id {
            menu::ids::RELOAD_INTERFACE => {
                if let Err(error) = webview_reload::reload_active_window(app, false) {
                    log::warn!("[webview] failed to reload the interface: {error}");
                }
            }
            menu::ids::RESET_UI_CACHE => {
                if let Err(error) = webview_reload::reload_all_windows(app, true) {
                    log::warn!("[webview] failed to reset the interface cache: {error}");
                }
            }
            _ => menu::dispatch(app, id),
        }
    });
    let handle_for_rebuild = handle.clone();
    app.listen(events::APP_EVENT, move |event| {
        if event.payload().to_string().contains("settingsChanged")
            || event.payload().to_string().contains("workspaceChanged")
        {
            rebuild_menu(&handle_for_rebuild);
        }
    });
    rebuild_menu(&handle);
}

fn rebuild_menu(app: &tauri::AppHandle) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let persistence = state.persistence();
    let config = persistence.config();
    let locale = i18n::resolve(&config.language);
    let shortcuts = persistence.resolved_shortcuts();
    let window_mode = persistence.workspace().window_mode;
    menu::install(
        app,
        locale,
        &shortcuts,
        &config.recent_repos,
        window_mode,
        config.view.diff_char_diff,
    );
}

/// Write logs to stdout in a debug build and to the platform log directory
/// always, so a release build still leaves a diagnosable trail.
fn log_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use log::LevelFilter;
    use tauri_plugin_log::{Target, TargetKind};

    tauri_plugin_log::Builder::new()
        .targets([
            Target::new(TargetKind::Stdout),
            Target::new(TargetKind::LogDir { file_name: None }),
        ])
        .level(if cfg!(debug_assertions) {
            LevelFilter::Debug
        } else {
            LevelFilter::Info
        })
        // Reading the OS keychain opens a D-Bus session, and the Secret Service
        // client logs every handshake at INFO. Those lines say nothing about
        // this application and would bury the ones that do.
        .level_for("zbus", LevelFilter::Warn)
        .level_for("secret_service", LevelFilter::Warn)
        .level_for("tracing", LevelFilter::Warn)
        .build()
}

/// Track main-window focus for the active-repository refresh monitor.
fn install_window_hooks(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.on_window_event(|window, event| match event {
        // Standard Tauri window-content webviews report native drops as window
        // events, not as WebviewEvent::DragDrop.
        WindowEvent::DragDrop(_) => drag_drop::handle_window_event(window, event),
        WindowEvent::Focused(focused) if window.label() == "main" => {
            if let Some(state) = window.app_handle().try_state::<AppState>() {
                state.set_main_window_focused(*focused);
            }
        }
        // A destroyed webview never runs its own cleanup, so a comparison
        // started by it would keep running and keep parsing diffs for
        // nobody. Cancelling here is the only place that still knows which
        // repository the window belonged to.
        WindowEvent::Destroyed => {
            if let Some(state) = window.app_handle().try_state::<AppState>()
                && window.label() == "main"
            {
                state.set_main_window_focused(false);
            }
            if let Some(repo_id) = window
                .label()
                .strip_prefix("compare-")
                .and_then(|rest| rest.parse::<u64>().ok())
                && let Some(state) = window.app_handle().try_state::<AppState>()
            {
                state.with_repo(repo_id, |session| session.cancel_compare());
            }
        }
        _ => {}
    })
}
