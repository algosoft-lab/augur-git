import * as ipc from '../bridge/ipc';

const RESET_QUERY_PARAM = 'reset-ui-cache';

export interface ReloadOptions {
  resetCache?: boolean;
  allWindows?: boolean;
}

/**
 * Remove the shell's cache-reset marker from the address after a forced reload.
 *
 * The native shell navigates to the same page with a fresh nonce in the query
 * string, so the marker is consumed here before the app reads its role and
 * repository parameters.
 */
export function consumeBootCacheReset(): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  if (!params.has(RESET_QUERY_PARAM)) return;
  params.delete(RESET_QUERY_PARAM);
  const query = params.toString();
  const cleanUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
  try {
    window.history.replaceState(null, '', cleanUrl);
  } catch {
    /* Some custom protocol webviews reject replaceState; ignore safely. */
  }
}

/** Reload the interface through the shell, with a browser fallback. */
export async function reloadInterface(options?: ReloadOptions): Promise<void> {
  try {
    await ipc.reloadWebview(options);
  } catch {
    if (typeof window !== 'undefined') window.location.reload();
  }
}
