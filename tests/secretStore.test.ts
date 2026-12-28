import { describe, expect, it } from 'vitest';
import { GEMINI_API_KEY_NAME, createBrowserSecretStore } from '../src/lib/secretStore';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe('secretStore', () => {
  it('stores, trims, retrieves, and clears secrets via browser fallback', async () => {
    const store = createBrowserSecretStore(createMemoryStorage());

    expect(store.backend).toBe('browser');
    expect(await store.get(GEMINI_API_KEY_NAME)).toBe('');

    await store.set(GEMINI_API_KEY_NAME, '  AIza-test-123  ');
    expect(await store.get(GEMINI_API_KEY_NAME)).toBe('AIza-test-123');

    await store.set(GEMINI_API_KEY_NAME, '   ');
    expect(await store.get(GEMINI_API_KEY_NAME)).toBe('');

    await store.set(GEMINI_API_KEY_NAME, 'AIza-again');
    await store.remove(GEMINI_API_KEY_NAME);
    expect(await store.get(GEMINI_API_KEY_NAME)).toBe('');
  });
});
