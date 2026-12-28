export const PRESET_SCHEMA_VERSION = 1 as const;

export const LUT_IDS = [
  'none',
  'portra_400_v2',
  'cinestill_800t',
  'fuji_superia',
  'hp5_bw',
  'kodak_gold',
  'matte_fade',
  'classic_chrome',
  'classic_neg',
  'eterna',
  'bleach_bypass',
  'kodachrome',
  'velvia',
  'cross_process',
  'acros_bw',
] as const;

export type LutId = (typeof LUT_IDS)[number];

export const PRESET_CATEGORIES = [
  'film',
  'cinematic',
  'moody',
  'warm',
  'clean',
  'retro',
  'glitch',
  'bw',
] as const;

export type PresetCategory = (typeof PRESET_CATEGORIES)[number];

export function isPresetCategory(value: unknown): value is PresetCategory {
  return typeof value === 'string' && (PRESET_CATEGORIES as readonly string[]).includes(value);
}

export const HSL_CHANNELS = [
  'red',
  'orange',
  'yellow',
  'green',
  'aqua',
  'blue',
  'purple',
  'magenta',
] as const;

export type HslChannel = (typeof HSL_CHANNELS)[number];

/** Named indices into HslTuple (wire format stays [hue, saturation, lightness] per v1 spec) */
export const HSL_INDEX = { hue: 0, saturation: 1, lightness: 2 } as const;

/** [hue, saturation, lightness] each in [-1.0, 1.0] */
export type HslTuple = [number, number, number];

export type HslParams = Record<HslChannel, HslTuple>;

export interface PresetParamsV1 {
  preset_strength: number;
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  temperature: number;
  tint: number;
  saturation: number;
  vibrance: number;
  sharpen: number;
  clarity: number;
  dehaze: number;
  bloom: number;
  halation: number;
  chromatic_aberration: number;
  rgb_split: number;
  scanlines: number;
  glitch: number;
  glitch_seed: number;
  pixelate: number;
  fade: number;
  grain: number;
  grain_size: number;
  vignette: number;
  skin_tone: number;
  split_tone_shadow_hue: number;
  split_tone_shadow_sat: number;
  split_tone_highlight_hue: number;
  split_tone_highlight_sat: number;
  hsl: HslParams;
  lut_id: LutId;
}

export type PresetSource = 'bundled' | 'ai_cached' | 'user_custom';

export interface PresetV1 {
  version: typeof PRESET_SCHEMA_VERSION;
  id: string;
  name: string;
  category?: PresetCategory;
  tags: string[];
  source: PresetSource;
  params: PresetParamsV1;
}

/** Scalar (non-HSL, non-LUT) numeric parameter keys for clamping/merging */
export type NumericParamKey = Exclude<keyof PresetParamsV1, 'hsl' | 'lut_id'>;

export const PARAM_BOUNDS: Record<NumericParamKey, [number, number]> = {
  preset_strength: [0, 1],
  exposure: [-2, 2],
  contrast: [-1, 1],
  highlights: [-1, 1],
  shadows: [-1, 1],
  temperature: [-1, 1],
  tint: [-1, 1],
  saturation: [-1, 1],
  vibrance: [-1, 1],
  sharpen: [0, 1],
  clarity: [-1, 1],
  dehaze: [-1, 1],
  bloom: [0, 1],
  halation: [0, 1],
  chromatic_aberration: [0, 1],
  rgb_split: [0, 1],
  scanlines: [0, 1],
  glitch: [0, 1],
  glitch_seed: [0, 1],
  pixelate: [0, 1],
  fade: [0, 1],
  grain: [0, 1],
  grain_size: [0, 1],
  vignette: [0, 1],
  skin_tone: [-1, 1],
  split_tone_shadow_hue: [0, 1],
  split_tone_shadow_sat: [0, 1],
  split_tone_highlight_hue: [0, 1],
  split_tone_highlight_sat: [0, 1],
};

export const NUMERIC_PARAM_KEYS = Object.keys(PARAM_BOUNDS) as NumericParamKey[];

export function createZeroHsl(): HslParams {
  return {
    red: [0, 0, 0],
    orange: [0, 0, 0],
    yellow: [0, 0, 0],
    green: [0, 0, 0],
    aqua: [0, 0, 0],
    blue: [0, 0, 0],
    purple: [0, 0, 0],
    magenta: [0, 0, 0],
  };
}

export function createDefaultParams(): PresetParamsV1 {
  return {
    preset_strength: 1,
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    temperature: 0,
    tint: 0,
    saturation: 0,
    vibrance: 0,
    sharpen: 0,
    clarity: 0,
    dehaze: 0,
    bloom: 0,
    halation: 0,
    chromatic_aberration: 0,
    rgb_split: 0,
    scanlines: 0,
    glitch: 0,
    glitch_seed: 0.42,
    pixelate: 0,
    fade: 0,
    grain: 0,
    grain_size: 0.4,
    vignette: 0,
    skin_tone: 0,
    split_tone_shadow_hue: 0.58,
    split_tone_shadow_sat: 0,
    split_tone_highlight_hue: 0.1,
    split_tone_highlight_sat: 0,
    hsl: createZeroHsl(),
    lut_id: 'none',
  };
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

export function isLutId(value: unknown): value is LutId {
  return typeof value === 'string' && (LUT_IDS as readonly string[]).includes(value);
}

export function clampHsl(raw: unknown): HslParams {
  const out = createZeroHsl();
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  for (const ch of HSL_CHANNELS) {
    const entry = obj[ch];
    if (Array.isArray(entry)) {
      out[ch] = [
        clamp(Number(entry[0] ?? 0), -1, 1),
        clamp(Number(entry[1] ?? 0), -1, 1),
        clamp(Number(entry[2] ?? 0), -1, 1),
      ];
    }
  }
  return out;
}

export function clampParams(raw: Partial<PresetParamsV1> | Record<string, unknown>): PresetParamsV1 {
  const defaults = createDefaultParams();
  const obj = raw as Record<string, unknown>;
  const out: PresetParamsV1 = {
    ...defaults,
    hsl: clampHsl(obj.hsl),
    lut_id: isLutId(obj.lut_id) ? obj.lut_id : 'none',
  };
  for (const key of NUMERIC_PARAM_KEYS) {
    const [min, max] = PARAM_BOUNDS[key];
    const v = obj[key];
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[key] = clamp(v, min, max);
    }
  }
  return out;
}

export function sanitizePreset(raw: unknown, fallbackSource: PresetSource = 'user_custom'): PresetV1 | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const paramsRaw = obj.params;
  if (!paramsRaw || typeof paramsRaw !== 'object') return null;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : 'Untitled Look';
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_')
          .slice(0, 80)
      : `preset_${Date.now()}`;
  const tags = Array.isArray(obj.tags)
    ? obj.tags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().toLowerCase())
        .slice(0, 16)
    : [];
  const source: PresetSource =
    obj.source === 'bundled' || obj.source === 'ai_cached' || obj.source === 'user_custom'
      ? obj.source
      : fallbackSource;

  const category = isPresetCategory(obj.category) ? obj.category : undefined;

  return {
    version: PRESET_SCHEMA_VERSION,
    id,
    name,
    ...(category ? { category } : {}),
    tags,
    source,
    params: clampParams(paramsRaw as Record<string, unknown>),
  };
}
