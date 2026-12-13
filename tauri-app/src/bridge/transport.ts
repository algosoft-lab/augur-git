/**
 * The transport seam under the bridge.
 *
 * The desktop build talks to the Tauri runtime: named commands with JSON
 * arguments, and named events with JSON payloads, so the rest of the bridge
 * reads as typed function calls rather than command strings.
 */

export type UnlistenFn = () => void;

export interface Transport {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  /** Subscribe to a global event. */
  listen<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn>;
  /** Subscribe to an event scoped to this window. */
  windowListen<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn>;
  /** Emit an event to the backend. */
  emit(event: string, payload: unknown): Promise<void>;
}

async function tauriTransport(): Promise<Transport> {
  const { invoke } = await import('@tauri-apps/api/core');
  const { emit, listen } = await import('@tauri-apps/api/event');
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  return {
    invoke: (command, args) => invoke(command, args),
    listen: (event, handler) => listen(event, (event) => handler(event.payload as never)),
    windowListen: (event, handler) =>
      getCurrentWindow().listen(event, (event) => handler(event.payload as never)),
    emit: (event, payload) => emit(event, payload)
  };
}

/** The transport for this runtime, created once and shared. */
export async function createTransport(): Promise<Transport> {
  return tauriTransport();
}
