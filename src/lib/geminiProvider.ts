import {
  HSL_CHANNELS,
  LUT_IDS,
  NUMERIC_PARAM_KEYS,
  PARAM_BOUNDS,
  PRESET_SCHEMA_VERSION,
  sanitizePreset,
  type PresetV1,
} from '../types/preset';

const MODEL_STORAGE_KEY = 'grainroom_gemini_model';
const ANALYZE_PHOTO_STORAGE_KEY = 'grainroom_gemini_analyze_photo';

export interface GeminiInlineImage {
  mimeType: string;
  base64Data: string;
}

export function getStoredGeminiAnalyzePhoto(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(ANALYZE_PHOTO_STORAGE_KEY) === 'true';
}

export function setStoredGeminiAnalyzePhoto(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(ANALYZE_PHOTO_STORAGE_KEY, enabled ? 'true' : 'false');
}

/**
 * Curated lightweight Gemini models available to select in the AI tab.
 * Falls back automatically if a model returns 404 (deprecated / unavailable for a key).
 */
export const GEMINI_MODELS = [
  'gemini-helium',
  'gemini-4-hydrogen',
] as const;

export type GeminiModelId = (typeof GEMINI_MODELS)[number];

export const GEMINI_MODEL_LABELS: Record<GeminiModelId, string> = {
  'gemini-helium': 'Gemini Helium',
  'gemini-4-hydrogen': 'Gemini Hydrogen',
};

export function getStoredGeminiModel(): string {
  if (typeof localStorage === 'undefined') return GEMINI_MODELS[0];
  const stored = localStorage.getItem(MODEL_STORAGE_KEY) ?? '';
  return (GEMINI_MODELS as readonly string[]).includes(stored) ? stored : GEMINI_MODELS[0];
}

export function setStoredGeminiModel(model: string): void {
  if (typeof localStorage === 'undefined') return;
  const trimmed = model.trim();
  if ((GEMINI_MODELS as readonly string[]).includes(trimmed)) {
    localStorage.setItem(MODEL_STORAGE_KEY, trimmed);
  } else {
    localStorage.removeItem(MODEL_STORAGE_KEY);
  }
}

export interface GeminiPresetProvider {
  compilePrompt(prompt: string, image?: GeminiInlineImage): Promise<PresetV1>;
}

const HSL_SCHEMA_PROPERTIES = Object.fromEntries(
  HSL_CHANNELS.map((ch) => [
    ch,
    {
      type: 'ARRAY',
      items: { type: 'NUMBER' },
      minItems: 3,
      maxItems: 3,
    },
  ])
);

const NUMERIC_SCHEMA_PROPERTIES = Object.fromEntries(
  NUMERIC_PARAM_KEYS.map((key) => [key, { type: 'NUMBER' }])
);

const PRESET_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: ['id', 'name', 'tags', 'params'],
  properties: {
    id: { type: 'STRING' },
    name: { type: 'STRING' },
    tags: { type: 'ARRAY', items: { type: 'STRING' } },
    params: {
      type: 'OBJECT',
      required: [...NUMERIC_PARAM_KEYS, 'hsl', 'lut_id'],
      properties: {
        ...NUMERIC_SCHEMA_PROPERTIES,
        hsl: {
          type: 'OBJECT',
          required: [...HSL_CHANNELS],
          properties: HSL_SCHEMA_PROPERTIES,
        },
        lut_id: {
          type: 'STRING',
          enum: [...LUT_IDS],
        },
      },
    },
  },
};

function buildBoundsInstruction(): string {
  const groups = new Map<string, string[]>();
  for (const key of NUMERIC_PARAM_KEYS) {
    const [min, max] = PARAM_BOUNDS[key];
    const range = `[${min}..${max}]`;
    const list = groups.get(range) ?? [];
    list.push(key);
    groups.set(range, list);
  }
  const parts = Array.from(groups.entries()).map(
    ([range, keys]) => `${keys.join(', ')} ${range}`
  );
  parts.push('hsl values [-1..1]');
  return `Bounds: ${parts.join('; ')}.`;
}

function parseGeminiErrorMessage(status: number, errText: string, statusText: string): string {
  const trimmed = errText.trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string } };
      if (parsed.error?.message) {
        return `Gemini API error (${status}): ${parsed.error.message}`;
      }
    } catch {
      // Non-JSON error body; fall through without echoing raw upstream text
    }
  }
  return `Gemini API error (${status}): ${statusText || 'Request failed'}`;
}

export async function verifyGeminiApiKey(
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { ok: false, message: 'Enter an API key first.' };
  }

  try {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models';
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { 'x-goog-api-key': trimmed },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, message: parseGeminiErrorMessage(res.status, errText, res.statusText) };
    }
    return { ok: true, message: 'Key valid (connected to Gemini API).' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error verifying key.',
    };
  }
}

export function createByokGeminiProvider(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  preferredModel?: string
): GeminiPresetProvider {
  const selected = (preferredModel ?? getStoredGeminiModel()).trim();
  const candidates: string[] = [];
  if (selected) candidates.push(selected);
  for (const m of GEMINI_MODELS) {
    if (!candidates.includes(m)) candidates.push(m);
  }

  return {
    async compilePrompt(prompt: string, image?: GeminiInlineImage): Promise<PresetV1> {
      const systemInstruction = [
        'You are a film colorist preset compiler for a GPU WebGL2 photo editor.',
        'Convert the user vibe prompt into a single deterministic color grading preset JSON.',
        ...(image
          ? [
              'Analyze the attached photo (exposure, highlights, shadows, white balance, color casts, and skin tones) and tailor the preset parameters specifically for it alongside the user prompt.',
            ]
          : []),
        'NEVER include crop, rotation, straighten, perspective, or border properties.',
        buildBoundsInstruction(),
        `Choose lut_id strictly from: ${LUT_IDS.join(', ')}.`,
        'Return concise short preset name (max 20 chars) and 4-8 lowercase search tags.',
      ].join(' ');

      const userParts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [{ text: prompt }];
      if (image) {
        userParts.push({
          inlineData: {
            mimeType: image.mimeType,
            data: image.base64Data,
          },
        });
      }

      const requestBody = JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: userParts }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          responseSchema: PRESET_RESPONSE_SCHEMA,
        },
      });

      let lastErrorMessage = 'Gemini API request failed.';

      for (const modelName of candidates) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
        const res = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey.trim(),
          },
          body: requestBody,
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          lastErrorMessage = parseGeminiErrorMessage(res.status, errText, res.statusText);
          // Retry with the next configured model only when this model is unavailable (404)
          if (res.status === 404) continue;
          throw new Error(lastErrorMessage);
        }

        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          throw new Error('Gemini returned an empty preset response.');
        }

        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        const sanitized = sanitizePreset(
          {
            ...parsed,
            version: PRESET_SCHEMA_VERSION,
            source: 'ai_cached',
            params: {
              ...(parsed.params as Record<string, unknown>),
              preset_strength: 1,
            },
          },
          'ai_cached'
        );

        if (!sanitized) {
          throw new Error('Gemini response did not match the v1 preset schema.');
        }
        return sanitized;
      }

      throw new Error(lastErrorMessage);
    },
  };
}
