import { describe, expect, it, vi } from 'vitest';
import {
  GEMINI_MODELS,
  createByokGeminiProvider,
  verifyGeminiApiKey,
} from '../src/lib/geminiProvider';
import { NUMERIC_PARAM_KEYS, createDefaultParams } from '../src/types/preset';

describe('geminiProvider', () => {
  it('derives response schema fields and bounds instruction from preset.ts', async () => {
    let capturedBody: {
      systemInstruction: { parts: Array<{ text: string }> };
      generationConfig: { responseSchema: { properties: { params: { required: string[]; properties: Record<string, unknown> } } } };
    } | null = null;

    const fakeFetch: typeof fetch = vi.fn(async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body));
      const payload = {
        id: 'warm_dusk',
        name: 'Warm Dusk',
        tags: ['warm', 'dusk'],
        params: {
          ...createDefaultParams(),
          exposure: 99, // should be clamped to 2
          temperature: 0.35,
          lut_id: 'kodak_gold',
        },
      };
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const provider = createByokGeminiProvider('test-key', fakeFetch);
    const preset = await provider.compilePrompt('warm sunset film');

    expect(preset.source).toBe('ai_cached');
    expect(preset.params.exposure).toBe(2); // clamped from 99
    expect(preset.params.lut_id).toBe('kodak_gold');

    const schemaParams = capturedBody!.generationConfig.responseSchema.properties.params;
    for (const key of NUMERIC_PARAM_KEYS) {
      expect(schemaParams.required).toContain(key);
      expect(schemaParams.properties[key]).toEqual({ type: 'NUMBER' });
    }
    expect(schemaParams.required).toContain('hsl');
    expect(schemaParams.required).toContain('lut_id');

    const instruction = capturedBody!.systemInstruction.parts[0].text;
    expect(instruction).toContain('exposure [-2..2]');
    expect(instruction).toContain('hsl values [-1..1]');
  });

  it('surfaces HTTP errors cleanly and parses JSON error messages', async () => {
    const fakeFetch: typeof fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ error: { code: 429, message: 'Quota exceeded for this key.' } }),
          { status: 429, statusText: 'Too Many Requests' }
        )
    );
    const provider = createByokGeminiProvider('test-key', fakeFetch);
    await expect(provider.compilePrompt('moody rain')).rejects.toThrow(
      'Gemini API error (429): Quota exceeded for this key.'
    );
  });

  it('falls back to the next model when the primary returns 404', async () => {
    const calledUrls: string[] = [];
    const fakeFetch: typeof fetch = vi.fn(async (url) => {
      calledUrls.push(String(url));
      if (calledUrls.length === 1) {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'Model deprecated.' } }),
          { status: 404 }
        );
      }
      const payload = {
        id: 'cyber_glow',
        name: 'Cyber Glow',
        tags: ['cyber'],
        params: createDefaultParams(),
      };
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
        }),
        { status: 200 }
      );
    });

    const provider = createByokGeminiProvider('test-key', fakeFetch);
    const preset = await provider.compilePrompt('cyber glow');

    expect(preset.id).toBe('cyber_glow');
    expect(calledUrls.length).toBe(2);
    expect(calledUrls[0]).toContain(GEMINI_MODELS[0]);
    expect(calledUrls[1]).toContain(GEMINI_MODELS[1]);
  });

  it('uses the selected model first (e.g. gemini-4-hydrogen)', async () => {
    const calledUrls: string[] = [];
    const fakeFetch: typeof fetch = vi.fn(async (url) => {
      calledUrls.push(String(url));
      const payload = {
        id: 'soft_mist',
        name: 'Soft Mist',
        tags: ['soft'],
        params: createDefaultParams(),
      };
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
        }),
        { status: 200 }
      );
    });

    const provider = createByokGeminiProvider('test-key', fakeFetch, 'gemini-4-hydrogen');
    await provider.compilePrompt('soft mist');
    expect(calledUrls[0]).toContain('gemini-4-hydrogen');
  });

  it('attaches resized inlineData image and analysis instruction when provided', async () => {
    let capturedBody: {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{
        parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
      }>;
    } | null = null;

    const fakeFetch: typeof fetch = vi.fn(async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body));
      const payload = {
        id: 'balanced_scene',
        name: 'Balanced Scene',
        tags: ['balanced', 'portrait'],
        params: createDefaultParams(),
      };
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
        }),
        { status: 200 }
      );
    });

    const provider = createByokGeminiProvider('test-key', fakeFetch);
    await provider.compilePrompt('fix lighting and warm up', {
      mimeType: 'image/jpeg',
      base64Data: 'QUJDRA==',
    });

    const parts = capturedBody!.contents[0].parts;
    expect(parts).toHaveLength(2);
    expect(parts[0]).toEqual({ text: 'fix lighting and warm up' });
    expect(parts[1]).toEqual({
      inlineData: { mimeType: 'image/jpeg', data: 'QUJDRA==' },
    });
    expect(capturedBody!.systemInstruction.parts[0].text).toContain('Analyze the attached photo');
  });

  it('verifies API key cleanly using the x-goog-api-key header', async () => {
    let capturedUrl = '';
    let capturedHeaders: HeadersInit | undefined;
    const fakeFetch: typeof fetch = vi.fn(async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = init?.headers;
      return new Response(JSON.stringify({ models: [] }), { status: 200 });
    });
    const result = await verifyGeminiApiKey('test-key', fakeFetch);
    expect(result.ok).toBe(true);
    expect(result.message).toContain('Key valid');
    expect(capturedUrl).not.toContain('test-key');
    expect(capturedUrl).not.toContain('?key=');
    expect(capturedHeaders).toEqual({ 'x-goog-api-key': 'test-key' });
  });

  it('does not echo raw non-JSON error bodies', async () => {
    const fakeFetch: typeof fetch = vi.fn(
      async () =>
        new Response('<html>internal secret trace</html>', {
          status: 500,
          statusText: 'Internal Server Error',
        })
    );
    const provider = createByokGeminiProvider('test-key', fakeFetch);
    await expect(provider.compilePrompt('moody rain')).rejects.toThrow(
      'Gemini API error (500): Internal Server Error'
    );
  });
});
