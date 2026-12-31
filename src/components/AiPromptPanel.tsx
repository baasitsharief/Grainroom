import { useState } from 'react';
import { Image as ImageIcon, Loader2, Sparkles } from 'lucide-react';
import { GEMINI_MODELS, GEMINI_MODEL_LABELS } from '../lib/geminiProvider';

interface AiPromptPanelProps {
  hasApiKey: boolean;
  selectedModel: string;
  onModelChange: (model: string) => void;
  analyzePhoto: boolean;
  onAnalyzePhotoChange: (enabled: boolean) => void;
  onSubmitPrompt: (prompt: string) => Promise<void>;
  lastStatus: { tier?: 'bundled' | 'cache' | 'ai'; message: string; isError?: boolean } | null;
  onOpenSettings: () => void;
}

const EXAMPLE_PROMPTS = [
  'Moody Portra warm fade',
  'Neon Tokyo rain night',
  'High contrast gritty Tri-X',
  'Soft Nordic overcast cool',
];

export function AiPromptPanel({
  hasApiKey,
  selectedModel,
  onModelChange,
  analyzePhoto,
  onAnalyzePhotoChange,
  onSubmitPrompt,
  lastStatus,
  onOpenSettings,
}: AiPromptPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);

  const run = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    try {
      await onSubmitPrompt(trimmed);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 px-3 py-2.5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(prompt);
        }}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe a film vibe (e.g., moody warm café)…"
          className="h-9 w-full min-w-0 rounded-md border border-neutral-800 bg-neutral-950 px-2.5 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-neutral-500 focus:outline-none sm:flex-1"
        />
        <div className="flex items-center gap-2 sm:shrink-0">
          <select
            aria-label="Gemini model"
            value={selectedModel}
            onChange={(e) => onModelChange(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-950 px-2 text-[11px] text-neutral-200 focus:border-neutral-500 focus:outline-none sm:w-auto sm:flex-none"
          >
            {GEMINI_MODELS.map((modelId) => (
              <option key={modelId} value={modelId}>
                {GEMINI_MODEL_LABELS[modelId]}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="flex h-9 shrink-0 items-center justify-center gap-1 rounded-md bg-neutral-100 px-3.5 text-xs font-semibold text-black disabled:opacity-40"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            <span>Apply</span>
          </button>
        </div>
      </form>

      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => onAnalyzePhotoChange(!analyzePhoto)}
          aria-pressed={analyzePhoto}
          title={
            analyzePhoto
              ? 'Sends a resized 512px copy of this photo to Gemini for scene-aware grading'
              : 'Off: text-only prompt (photo stays on device)'
          }
          className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors ${
            analyzePhoto
              ? 'border-neutral-200 bg-neutral-100 text-black'
              : 'border-neutral-800 bg-neutral-950 text-neutral-300 hover:border-neutral-600'
          }`}
        >
          <ImageIcon className="h-3 w-3" />
          <span>{analyzePhoto ? 'Photo attached' : 'Analyze photo'}</span>
        </button>
        <span className="h-3 w-px shrink-0 bg-neutral-800" />
        {EXAMPLE_PROMPTS.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => {
              setPrompt(ex);
              void run(ex);
            }}
            className="shrink-0 rounded-full border border-neutral-800 bg-neutral-950 px-2.5 py-1 text-[10px] text-neutral-300 active:bg-neutral-800"
          >
            {ex}
          </button>
        ))}
      </div>

      {lastStatus ? (
        <div
          className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-[11px] ${
            lastStatus.isError
              ? 'border-red-900/60 bg-red-950/30 text-red-300'
              : 'border-neutral-800 bg-neutral-950 text-neutral-300'
          }`}
        >
          <span className="truncate">{lastStatus.message}</span>
          {lastStatus.tier && (
            <span className="shrink-0 rounded bg-neutral-800 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-neutral-200">
              {lastStatus.tier === 'bundled'
                ? 'Tier 1 · Offline'
                : lastStatus.tier === 'cache'
                  ? 'Tier 2 · Cached'
                  : 'Tier 3 · AI Saved'}
            </span>
          )}
        </div>
      ) : (
        <div className="flex items-start justify-between gap-3 text-[11px] leading-snug text-neutral-500">
          <span>
            {analyzePhoto
              ? 'Sends a 512px JPEG copy with your prompt for scene-aware grading.'
              : 'Text-only · checks presets & local cache before calling AI.'}
          </span>
          {!hasApiKey && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 font-medium text-neutral-300 underline underline-offset-2"
            >
              Add API Key
            </button>
          )}
        </div>
      )}
    </div>
  );
}
