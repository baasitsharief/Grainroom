import type { PresetV1 } from '../types/preset';
import type { GeminiInlineImage, GeminiPresetProvider } from './geminiProvider';

const FILLER_WORDS = new Set([
  'a',
  'an',
  'the',
  'make',
  'it',
  'this',
  'my',
  'photo',
  'picture',
  'image',
  'look',
  'like',
  'vibe',
  'style',
  'give',
  'me',
  'with',
  'and',
  'of',
  'for',
  'to',
  'in',
  'on',
  'very',
  'really',
  'bit',
  'more',
  'please',
  'filter',
  'preset',
  'edit',
]);

export function normalizePromptTokens(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !FILLER_WORDS.has(w));
  return Array.from(new Set(cleaned));
}

export function scorePresetMatch(queryTokens: string[], preset: PresetV1): number {
  if (queryTokens.length === 0) return 0;
  const nameTokens = normalizePromptTokens(preset.name);
  const tagTokens = preset.tags.flatMap((t) => normalizePromptTokens(t));
  const haystack = new Set([...nameTokens, ...tagTokens, ...normalizePromptTokens(preset.id.replace(/_/g, ' '))]);

  let hits = 0;
  for (const token of queryTokens) {
    if (haystack.has(token)) {
      hits += 1;
    } else if (preset.name.toLowerCase().includes(token)) {
      hits += 0.9;
    } else if (preset.tags.some((t) => t.includes(token) || token.includes(t))) {
      hits += 0.5;
    }
  }
  return hits / queryTokens.length;
}

export function findBestPresetMatch(
  query: string,
  candidates: PresetV1[],
  minScore = 0.6
): { preset: PresetV1; score: number } | null {
  const tokens = normalizePromptTokens(query);
  if (tokens.length === 0) return null;

  let best: PresetV1 | null = null;
  let bestScore = 0;
  for (const preset of candidates) {
    const score = scorePresetMatch(tokens, preset);
    if (score > bestScore) {
      bestScore = score;
      best = preset;
    }
  }

  if (best && bestScore >= minScore) {
    return { preset: best, score: bestScore };
  }
  return null;
}

export type ResolutionResult =
  | { status: 'resolved'; tier: 'bundled' | 'cache' | 'ai'; preset: PresetV1; score?: number }
  | { status: 'needs_key'; message: string };

/**
 * 3-Tier Preset Resolution:
 *   Tier 1: Bundled core presets (0 AI calls)
 *   Tier 2: IndexedDB ai_cached + user_custom Recipes (0 AI calls)
 *   Tier 3: Optional BYOK Gemini Structured Outputs -> caller persists forever
 */
export async function resolvePromptPreset(options: {
  prompt: string;
  bundledPresets: PresetV1[];
  cachedPresets: PresetV1[];
  provider: GeminiPresetProvider | null;
  image?: GeminiInlineImage;
  onCachePreset?: (preset: PresetV1) => Promise<void>;
}): Promise<ResolutionResult> {
  const { prompt, bundledPresets, cachedPresets, provider, image, onCachePreset } = options;

  // When the user explicitly attaches the photo for analysis, skip offline keyword
  // matching so Gemini inspects the actual lighting/colors of this image.
  if (!image) {
    // Tier 1: Bundled library
    const bundledHit = findBestPresetMatch(prompt, bundledPresets, 0.6);
    if (bundledHit) {
      return { status: 'resolved', tier: 'bundled', preset: bundledHit.preset, score: bundledHit.score };
    }

    // Tier 2: Local AI cache & user Recipes
    const cacheHit = findBestPresetMatch(prompt, cachedPresets, 0.55);
    if (cacheHit) {
      return { status: 'resolved', tier: 'cache', preset: cacheHit.preset, score: cacheHit.score };
    }
  }

  // Tier 3: Gemini fallback (only if BYOK key configured)
  if (!provider) {
    return {
      status: 'needs_key',
      message: image
        ? 'Add a Gemini API key in Settings to analyze your photo and generate a tailored look.'
        : 'No offline preset matched that prompt. Add an optional Gemini API key in Settings to compile and cache new looks forever.',
    };
  }

  const compiled = await provider.compilePrompt(prompt, image);
  if (onCachePreset) {
    await onCachePreset(compiled);
  }
  return { status: 'resolved', tier: 'ai', preset: compiled };
}
