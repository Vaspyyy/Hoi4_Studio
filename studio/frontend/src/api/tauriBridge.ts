declare global {
  interface Window {
    __TAURI_INTERNALS__?: {
      invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
    };
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

export async function rpc<T>(
  method: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  if (!window.__TAURI_INTERNALS__) {
    throw new Error(
      "Tauri IPC bridge unavailable. Launch H4S 2.0 via the Tauri desktop shell.",
    );
  }
  return (await window.__TAURI_INTERNALS__.invoke("sdk_rpc", {
    method,
    params,
  })) as T;
}

export async function checkSmokeMode(): Promise<boolean> {
  if (!window.__TAURI_INTERNALS__) return false;
  try {
    return Boolean(await window.__TAURI_INTERNALS__.invoke("is_smoke_mode"));
  } catch {
    return false;
  }
}

export async function reportSmokeComplete(payload: unknown): Promise<void> {
  if (!window.__TAURI_INTERNALS__) return;
  await window.__TAURI_INTERNALS__.invoke("smoke_complete", {
    payload: JSON.stringify(payload),
  });
}
