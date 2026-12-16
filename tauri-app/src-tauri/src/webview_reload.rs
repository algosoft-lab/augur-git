//! Reloading webview windows from the shell.
//!
//! Both reload paths live in Rust so the native menu can recover a wedged
//! webview without going through JavaScript first.

use std::sync::atomic::{AtomicU64, Ordering};

use tauri::{AppHandle, Manager, WebviewWindow};

static RESET_CACHE_NONCE: AtomicU64 = AtomicU64::new(0);

/// Replace any previous cache-reset marker while keeping the window role and
/// repository parameters the page needs to boot as the same surface.
fn cache_reset_url(mut url: tauri::Url, nonce: u64) -> tauri::Url {
    let kept_pairs: Vec<(String, String)> = url
        .query_pairs()
        .filter(|(key, _)| key != "reset-ui-cache")
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect();
    {
        let mut pairs = url.query_pairs_mut();
        pairs.clear();
        for (key, value) in kept_pairs {
            pairs.append_pair(&key, &value);
        }
        pairs.append_pair("reset-ui-cache", &nonce.to_string());
    }
    url
}

/// Reload one window. `reset_cache` navigates to a cache-busted copy of the
/// window's URL so the document and its assets are fetched again instead of
/// served from the webview cache. `clear_browsing_data` is separate because a
/// multi-window reset shares one webview profile and only needs to clear it
/// once.
fn reload_window_inner(
    window: &WebviewWindow,
    reset_cache: bool,
    clear_browsing_data: bool,
) -> Result<(), String> {
    if reset_cache {
        if clear_browsing_data {
            // Best-effort: older runtimes may not implement browsing-data
            // clearing; the cache-busted navigation still reloads the page.
            let _ = window.clear_all_browsing_data();
        }
        if let Ok(url) = window.url() {
            let nonce = RESET_CACHE_NONCE.fetch_add(1, Ordering::Relaxed) + 1;
            if window.navigate(cache_reset_url(url, nonce)).is_ok() {
                return Ok(());
            }
        }
    }
    window.reload().map_err(|error| error.to_string())
}

pub(crate) fn reload_window(window: &WebviewWindow, reset_cache: bool) -> Result<(), String> {
    reload_window_inner(window, reset_cache, reset_cache)
}

/// Reload every webview window in the app instance.
pub(crate) fn reload_all_windows(app: &AppHandle, reset_cache: bool) -> Result<(), String> {
    let windows: Vec<(String, WebviewWindow)> = app.webview_windows().into_iter().collect();
    if reset_cache {
        if let Some((_, first)) = windows.first() {
            let _ = first.clear_all_browsing_data();
        }
    }
    let mut failures = Vec::new();
    for (label, window) in windows {
        if let Err(error) = reload_window_inner(&window, reset_cache, false) {
            failures.push(format!("{label}: {error}"));
        }
    }
    if failures.is_empty() {
        Ok(())
    } else {
        Err(failures.join("; "))
    }
}

/// Reload the focused window, falling back to the main window when the menu
/// activation arrives while no window reports focus.
pub(crate) fn reload_active_window(app: &AppHandle, reset_cache: bool) -> Result<(), String> {
    let target = app
        .webview_windows()
        .into_values()
        .find(|window| window.is_focused().unwrap_or(false))
        .or_else(|| app.get_webview_window("main"));
    match target {
        Some(window) => reload_window(&window, reset_cache),
        None => Ok(()),
    }
}

/// Reload the caller's window, or every window for the hard reset action.
#[tauri::command]
pub fn reload_webview(
    window: WebviewWindow,
    reset_cache: Option<bool>,
    all_windows: Option<bool>,
) -> Result<(), String> {
    let reset_cache = reset_cache.unwrap_or(false);
    if all_windows.unwrap_or(false) {
        reload_all_windows(window.app_handle(), reset_cache)
    } else {
        reload_window(&window, reset_cache)
    }
}

#[cfg(test)]
mod tests {
    use super::cache_reset_url;

    #[test]
    fn cache_reset_url_preserves_window_parameters_and_replaces_the_nonce() {
        let url = tauri::Url::parse(
            "http://localhost:1420/index.html?window=compare&repo=7&reset-ui-cache=3",
        )
        .unwrap();
        assert_eq!(
            cache_reset_url(url, 42).as_str(),
            "http://localhost:1420/index.html?window=compare&repo=7&reset-ui-cache=42"
        );
    }

    #[test]
    fn cache_reset_url_adds_the_marker_to_a_clean_url() {
        let url = tauri::Url::parse("tauri://localhost/index.html?window=main").unwrap();
        assert_eq!(
            cache_reset_url(url, 1).as_str(),
            "tauri://localhost/index.html?window=main&reset-ui-cache=1"
        );
    }
}
