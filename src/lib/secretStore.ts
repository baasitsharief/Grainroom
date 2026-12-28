import { invoke } from '@tauri-apps/api/core';

export const GEMINI_API_KEY_NAME = 'grainroom_gemini_api_key';
const SESSION_ONLY_PREF_KEY = 'grainroom_secret_session_only';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Platform-agnostic secret storage interface.
 * - Tauri v2 Desktop: OS Keychain / Windows Credential Manager / Secret Service via Rust `keyring`
 * - Tauri v2 Android: Android Keystore (AES-256-GCM) via `KeystoreHelper` JNI bridge
 * - Browser dev/PWA mode: localStorage (default) or sessionStorage (when session-only mode is enabled)
 */
export interface SecretStore {
  readonly backend: 'browser' | 'native';
  get(key: string): Promise<string>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function getBrowserSessionOnlyPref(
  local: StorageLike | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): boolean {
  return local?.getItem(SESSION_ONLY_PREF_KEY) === 'true';
}

export function setBrowserSessionOnlyPref(
  sessionOnly: boolean,
  local: StorageLike | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): void {
  if (!local) return;
  if (sessionOnly) {
    local.setItem(SESSION_ONLY_PREF_KEY, 'true');
  } else {
    local.removeItem(SESSION_ONLY_PREF_KEY);
  }
}

export function createBrowserSecretStore(
  local: StorageLike | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
  session: StorageLike | undefined = typeof sessionStorage !== 'undefined'
    ? sessionStorage
    : undefined
): SecretStore {
  return {
    backend: 'browser',
    async get(key) {
      return getBrowserSessionOnlyPref(local)
        ? (session?.getItem(key) ?? '')
        : (local?.getItem(key) ?? session?.getItem(key) ?? '');
    },
    async set(key, value) {
      const trimmed = value.trim();
      const useSession = getBrowserSessionOnlyPref(local);
      if (!trimmed) {
        local?.removeItem(key);
        session?.removeItem(key);
        return;
      }
      if (useSession) {
        session?.setItem(key, trimmed);
        local?.removeItem(key);
      } else {
        local?.setItem(key, trimmed);
        session?.removeItem(key);
      }
    },
    async remove(key) {
      local?.removeItem(key);
      session?.removeItem(key);
    },
  };
}

export function createTauriSecretStore(): SecretStore {
  return {
    backend: 'native',
    async get(key) {
      return await invoke<string>('secret_get', { key });
    },
    async set(key, value) {
      await invoke('secret_set', { key, value: value.trim() });
    },
    async remove(key) {
      await invoke('secret_remove', { key });
    },
  };
}

/**
 * Returns the active SecretStore for the current runtime.
 */
export function createSecretStore(): SecretStore {
  return isTauriRuntime() ? createTauriSecretStore() : createBrowserSecretStore();
}
