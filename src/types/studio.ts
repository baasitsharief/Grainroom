import { PRESET_SCHEMA_VERSION, type HslParams, type PresetParamsV1 } from './preset';

export type AspectRatioPreset = 'original' | '1:1' | '4:5' | '3:2' | '16:9' | 'free';

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GeometryState {
  aspectRatio: AspectRatioPreset;
  cropRect: CropRect;
  /** Clockwise rotation in degrees: 0 | 90 | 180 | 270 */
  rotation: 0 | 90 | 180 | 270;
  flipX: boolean;
  flipY: boolean;
  /** Straighten angle in degrees (-45..45) */
  straighten: number;
  /** Horizontal perspective skew (-1..1) */
  perspectiveX: number;
  /** Vertical perspective skew (-1..1) */
  perspectiveY: number;
}

export type HexColor = `#${string}`;

export interface BorderState {
  /** Normalized frame thickness (0..0.15) */
  width: number;
  color: HexColor;
}

/** Manual deltas layered on top of activePreset * preset_strength */
export type ManualAdjustments = Partial<Omit<PresetParamsV1, 'preset_strength' | 'lut_id' | 'hsl'>> & {
  hsl?: Partial<HslParams>;
};

export interface EditState {
  version: typeof PRESET_SCHEMA_VERSION;
  activePresetId: string | null;
  preset_strength: number;
  manualAdjustments: ManualAdjustments;
  geometry: GeometryState;
  border: BorderState;
}

export interface StudioPhoto {
  id: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
  createdAt: number;
  updatedAt: number;
  editState: EditState;
}

export interface CopiedEdits {
  activePresetId: string | null;
  preset_strength: number;
  manualAdjustments: ManualAdjustments;
  border: BorderState;
}

export function createDefaultGeometry(): GeometryState {
  return {
    aspectRatio: 'original',
    cropRect: { x: 0, y: 0, w: 1, h: 1 },
    rotation: 0,
    flipX: false,
    flipY: false,
    straighten: 0,
    perspectiveX: 0,
    perspectiveY: 0,
  };
}

export function createDefaultBorder(): BorderState {
  return {
    width: 0,
    color: '#ffffff',
  };
}

export function createDefaultEditState(): EditState {
  return {
    version: PRESET_SCHEMA_VERSION,
    activePresetId: null,
    preset_strength: 1,
    manualAdjustments: {},
    geometry: createDefaultGeometry(),
    border: createDefaultBorder(),
  };
}

export function cloneEditState(state: EditState): EditState {
  return structuredClone(state);
}
