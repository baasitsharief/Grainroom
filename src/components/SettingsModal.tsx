import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { verifyGeminiApiKey } from '../lib/geminiProvider';
import { getBrowserSessionOnlyPref, isTauriRuntime } from '../lib/secretStore';

interface SettingsModalProps {
  initialApiKey: string;
  onSaveApiKey: (key: string, sessionOnly?: boolean) => void;
  onClose: () => void;
}

export function SettingsModal({ initialApiKey, onSaveApiKey, onClose }: SettingsModalProps) {
  const [key, setKey] = useState(initialApiKey);
  const [sessionOnly, setSessionOnly] = useState(() => getBrowserSessionOnlyPref());
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const native = isTauriRuntime();

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    const result = await verifyGeminiApiKey(key);
    setStatus(result);
    setTesting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-xl border border-neutral-800 bg-[#111111] p-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-wide text-neutral-100">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-2">
          <label htmlFor="gemini-key" className="block text-xs font-medium text-neutral-200">
            Optional Gemini API Key (BYOK)
          </label>
          <div className="flex gap-2">
            <input
              id="gemini-key"
              type="password"
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                setStatus(null);
              }}
              placeholder="AIza…"
              className="min-w-0 flex-1 rounded-md border border-neutral-700 bg-black px-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-600 focus:border-neutral-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleTest()}
              disabled={testing || !key.trim()}
              className="flex shrink-0 items-center gap-1 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs font-medium text-neutral-200 transition-colors hover:border-neutral-500 hover:bg-neutral-800 disabled:opacity-40"
            >
              {testing && <Loader2 className="h-3 w-3 animate-spin" />}
              <span>Test</span>
            </button>
          </div>
          {status && (
            <p
              className={`rounded-md border px-2.5 py-1.5 text-[11px] ${
                status.ok
                  ? 'border-emerald-900/60 bg-emerald-950/30 text-emerald-300'
                  : 'border-red-900/60 bg-red-950/30 text-red-300'
              }`}
            >
              {status.message}
            </p>
          )}
          {!native && (
            <label className="flex cursor-pointer items-center gap-2 pt-1 text-[11px] text-neutral-300">
              <input
                type="checkbox"
                checked={sessionOnly}
                onChange={(e) => setSessionOnly(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-neutral-600 bg-black accent-neutral-200"
              />
              <span>Session only (clear when tab closes)</span>
            </label>
          )}
          <p className="text-[11px] leading-relaxed text-neutral-400">
            {native ? (
              <>
                Stored locally in your OS credential store (Android Keystore AES-256-GCM on
                Android).
              </>
            ) : (
              <>
                Stored locally in your browser&apos;s{' '}
                <code className="text-neutral-300">
                  {sessionOnly ? 'sessionStorage' : 'localStorage'}
                </code>{' '}
                only.
              </>
            )}{' '}
            Used exclusively when a prompt misses Tier 1 bundled presets and Tier 2 local cache. The
            editor works completely offline without a key.
          </p>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-neutral-800 px-3 py-1.5 text-xs text-neutral-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveApiKey(key, sessionOnly);
              onClose();
            }}
            className="rounded-md bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-black"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
