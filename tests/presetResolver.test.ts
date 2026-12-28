import { describe, expect, it, vi } from 'vitest';
import bundledRaw from '../src/presets/bundled.json';
import { normalizePromptTokens, resolvePromptPreset } from '../src/lib/presetResolver';
import { createDefaultParams, type PresetV1 } from '../src/types/preset';

const BUNDLED = bundledRaw as PresetV1[];

describe('3-tier preset resolver', () => {
  it('normalizes filler words from vibe prompts', () => {
    expect(normalizePromptTokens('Make this photo look like moody Portra')).toEqual(['moody', 'portra']);
  });

  it('hits Tier 1 bundled presets with zero AI calls', async () => {
    const compilePrompt = vi.fn();
    const res = await resolvePromptPreset({
      prompt: 'moody portra film vibe',
      bundledPresets: BUNDLED,
      cachedPresets: [],
      provider: { compilePrompt },
    });
    expect(res.status).toBe('resolved');
    if (res.status === 'resolved') {
      expect(res.tier).toBe('bundled');
      expect(res.preset.id).toBe('moody_portra');
    }
    expect(compilePrompt).not.toHaveBeenCalled();
  });

  it('hits Tier 2 cached Recipes before calling Gemini', async () => {
    const cached: PresetV1 = {
      version: 1,
      id: 'ai_desert_chrome',
      name: 'Desert Chrome',
      tags: ['desert', 'chrome', 'bleached'],
      source: 'ai_cached',
      params: createDefaultParams(),
    };
    const compilePrompt = vi.fn();
    const res = await resolvePromptPreset({
      prompt: 'bleached desert chrome',
      bundledPresets: BUNDLED,
      cachedPresets: [cached],
      provider: { compilePrompt },
    });
    expect(res.status).toBe('resolved');
    if (res.status === 'resolved') {
      expect(res.tier).toBe('cache');
      expect(res.preset.id).toBe('ai_desert_chrome');
    }
    expect(compilePrompt).not.toHaveBeenCalled();
  });

  it('returns needs_key on miss when no BYOK API key is configured', async () => {
    const res = await resolvePromptPreset({
      prompt: 'ultraviolet VHS dreamscape',
      bundledPresets: BUNDLED,
      cachedPresets: [],
      provider: null,
    });
    expect(res.status).toBe('needs_key');
  });

  it('calls Tier 3 provider once and caches result on miss', async () => {
    const generated: PresetV1 = {
      version: 1,
      id: 'ai_vhs_dream',
      name: 'VHS Dream',
      tags: ['vhs', 'dreamscape'],
      source: 'ai_cached',
      params: createDefaultParams(),
    };
    const compilePrompt = vi.fn().mockResolvedValue(generated);
    const onCachePreset = vi.fn().mockResolvedValue(undefined);

    const res = await resolvePromptPreset({
      prompt: 'ultraviolet VHS dreamscape',
      bundledPresets: BUNDLED,
      cachedPresets: [],
      provider: { compilePrompt },
      onCachePreset,
    });

    expect(res.status).toBe('resolved');
    if (res.status === 'resolved') {
      expect(res.tier).toBe('ai');
      expect(res.preset.id).toBe('ai_vhs_dream');
    }
    expect(compilePrompt).toHaveBeenCalledTimes(1);
    expect(onCachePreset).toHaveBeenCalledWith(generated);
  });

  it('bypasses Tier 1/2 cache when an image is explicitly attached for analysis', async () => {
    const generated: PresetV1 = {
      version: 1,
      id: 'ai_portra_tailored',
      name: 'Portra Tailored',
      tags: ['portra', 'tailored'],
      source: 'ai_cached',
      params: createDefaultParams(),
    };
    const compilePrompt = vi.fn().mockResolvedValue(generated);
    const onCachePreset = vi.fn().mockResolvedValue(undefined);
    const image = { mimeType: 'image/jpeg', base64Data: 'QUJDRA==' };

    const res = await resolvePromptPreset({
      prompt: 'moody portra film vibe', // would normally match Tier 1
      bundledPresets: BUNDLED,
      cachedPresets: [],
      provider: { compilePrompt },
      image,
      onCachePreset,
    });

    expect(res.status).toBe('resolved');
    if (res.status === 'resolved') {
      expect(res.tier).toBe('ai');
      expect(res.preset.id).toBe('ai_portra_tailored');
    }
    expect(compilePrompt).toHaveBeenCalledWith('moody portra film vibe', image);
    expect(onCachePreset).toHaveBeenCalledWith(generated);
  });
});
