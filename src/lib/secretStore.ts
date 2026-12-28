import { invoke } from '@tauri-apps/api/core';

export const GEMINI_API_KEY_NAME = 'grainroom_gemini_api_key';

/**
 * Platform-agnostic secret storage interface.
 * - Tauri v2 Desktop: OS Keychain / Windows Credential Manager / Secret Service via Rust `keyring`
 * - Tauri v2 Android: App-private file inside `app_data_dir/secrets` (ready for Android Keystore bridge)
 * - Browser dev/PWA mode: localStorage fallback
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

export function createBrowserSecretStore(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined =
    typeof localStorage !== 'undefined' ? localStorage : undefined
): SecretStore {
  return {
    backend: 'browser',
    async get(key) {
      return storage?.getItem(key) ?? '';
    },
    async set(key, value) {
      if (!storage) return;
      const trimmed = value.trim();
      if (trimmed) {
        storage.setItem(key, trimmed);
      } else {
        storage.removeItem(key);
      }
    },
    async remove(key) {
      storage?.removeItem(key);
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
