import { useMemo, useState } from 'react';
import { Shuffle } from 'lucide-react';
import {
  PARAM_BOUNDS,
  createDefaultParams,
  type NumericParamKey,
  type PresetParamsV1,
  type PresetV1,
} from '../types/preset';
import type { EditState } from '../types/studio';
import type { EffectCategory, EffectPreset } from '../presets/effects';
import { LookStripDrawer } from './LookStripDrawer';
import { SliderRow } from './SliderRow';

const DEFAULT_PARAMS = createDefaultParams();

export type EffectToolId =
  | 'grain'
  | 'bloom'
  | 'halation'
  | 'chromatic_aberration'
  | 'vignette'
  | 'glitch'
  | 'rgb_split'
  | 'scanlines'
  | 'pixelate';

type EffectParamKey = Exclude<NumericParamKey, 'preset_strength'>;

export const EFFECT_SCALAR_KEYS: EffectParamKey[] = [
  'grain',
  'grain_size',
  'bloom',
  'halation',
  'chromatic_aberration',
  'vignette',
  'glitch',
  'glitch_seed',
  'rgb_split',
  'scanlines',
  'pixelate',
];

const CATEGORY_LABELS: Record<EffectCategory, string> = {
  all: 'All',
  glitch: 'Glitch',
  glow: 'Glow',
  film: 'Film',
};

const EFFECT_CATEGORIES: EffectCategory[] = ['all', 'glitch', 'glow', 'film'];

const EFFECT_TOOLS: Array<{ id: EffectToolId; label: string }> = [
  { id: 'grain', label: 'Grain' },
  { id: 'bloom', label: 'Bloom' },
  { id: 'halation', label: 'Halation' },
  { id: 'chromatic_aberration', label: 'Fringe' },
  { id: 'vignette', label: 'Vignette' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'rgb_split', label: 'RGB Split' },
  { id: 'scanlines', label: 'Scanlines' },
  { id: 'pixelate', label: 'Pixelate' },
];

export function getPrimaryEffectTool(params: PresetParamsV1): EffectToolId {
  if (params.glitch > 0.001) return 'glitch';
  if (params.rgb_split > 0.001) return 'rgb_split';
  if (params.scanlines > 0.001) return 'scanlines';
  if (params.pixelate > 0.001) return 'pixelate';
  if (params.bloom > 0.001) return 'bloom';
  if (params.halation > 0.001) return 'halation';
  if (params.chromatic_aberration > 0.001) return 'chromatic_aberration';
  if (params.vignette > 0.001) return 'vignette';
  return 'grain';
}

export function buildEffectComboPatch(
  preset: EffectPreset | null,
  activeFilter: PresetV1 | null,
  presetStrength: number
): Partial<Record<EffectParamKey, number>> {
  const patch: Partial<Record<EffectParamKey, number>> = {};
  const strength = activeFilter ? Math.max(0, Math.min(1, presetStrength)) : 0;

  for (const key of EFFECT_SCALAR_KEYS) {
    if (key === 'grain_size' || key === 'glitch_seed') {
      patch[key] = preset ? preset.params[key] : DEFAULT_PARAMS[key];
    } else {
      const target = preset ? preset.params[key] : 0;
      const filterContribution = activeFilter ? activeFilter.params[key] * strength : 0;
      patch[key] = target - filterContribution;
    }
  }
  return patch;
}

interface EffectsPanelProps {
  effectPresets: EffectPreset[];
  activeEffectComboId: string | null;
  effectThumbnails: Record<string, string>;
  editState: EditState;
  activePreset: PresetV1 | null;
  effectiveParams: PresetParamsV1;
  thumbnailUrl: string | null;
  activeTool: EffectToolId;
  onActiveToolChange: (tool: EffectToolId) => void;
  onManualChange: (key: EffectParamKey, value: number) => void;
  onApplyEffectCombo: (preset: EffectPreset | null) => void;
  onCommit: () => void;
}

export function EffectsPanel({
  effectPresets,
  activeEffectComboId,
  effectThumbnails,
  editState,
  activePreset,
  effectiveParams,
  thumbnailUrl,
  activeTool,
  onActiveToolChange,
  onManualChange,
  onApplyEffectCombo,
  onCommit,
}: EffectsPanelProps) {
  const [selectedCategory, setSelectedCategory] = useState<EffectCategory>('all');
  const [expanded, setExpanded] = useState(false);

  const strength = activePreset ? Math.max(0, Math.min(1, editState.preset_strength)) : 0;

  // Sliders display the real effective value; dragging offsets cleanly around any active Filter.
  const setEffective = (key: EffectParamKey, targetValue: number) => {
    const presetContribution = activePreset ? activePreset.params[key] * strength : 0;
    onManualChange(key, targetValue - presetContribution);
  };

  const toolActiveMap: Record<EffectToolId, boolean> = {
    grain: effectiveParams.grain > 0.001,
    bloom: effectiveParams.bloom > 0.001,
    halation: effectiveParams.halation > 0.001,
    chromatic_aberration: effectiveParams.chromatic_aberration > 0.001,
    vignette: effectiveParams.vignette > 0.001,
    glitch: effectiveParams.glitch > 0.001,
    rgb_split: effectiveParams.rgb_split > 0.001,
    scanlines: effectiveParams.scanlines > 0.001,
    pixelate: effectiveParams.pixelate > 0.001,
  };

  const activeEffectCount = Object.values(toolActiveMap).filter(Boolean).length;
  const activeCombo = effectPresets.find((p) => p.id === activeEffectComboId) ?? null;

  const visiblePresets = useMemo(() => {
    if (selectedCategory === 'all') return effectPresets;
    return effectPresets.filter((p) => p.category === selectedCategory);
  }, [effectPresets, selectedCategory]);

  const handleSelectItem = (id: string) => {
    const preset = effectPresets.find((p) => p.id === id);
    if (!preset) return;
    if (activeEffectComboId === preset.id) {
      setExpanded((prev) => !prev);
      return;
    }
    onApplyEffectCombo(preset);
  };

  return (
    <LookStripDrawer
      expanded={expanded}
      onToggleExpanded={() => setExpanded((prev) => !prev)}
      showCustomizeToggle
      drawerContent={
        <>
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5">
            {EFFECT_TOOLS.map(({ id, label }) => {
              const isSelected = activeTool === id;
              const isEdited = toolActiveMap[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onActiveToolChange(id)}
                  className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    isSelected
                      ? 'border-neutral-200 bg-neutral-100 text-black'
                      : 'border-neutral-800 bg-neutral-900/70 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                  }`}
                >
                  <span>{label}</span>
                  {isEdited && (
                    <span
                      className={`h-1 w-1 rounded-full ${
                        isSelected ? 'bg-black' : 'bg-neutral-100'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex min-h-[32px] flex-col justify-center gap-1">
            {activeTool === 'grain' && (
              <>
                <SliderRow
                  label="Amount"
                  value={effectiveParams.grain}
                  min={0}
                  max={1}
                  onChange={(v) => setEffective('grain', v)}
                  onCommit={onCommit}
                />
                <SliderRow
                  label="Size"
                  value={effectiveParams.grain_size}
                  min={PARAM_BOUNDS.grain_size[0]}
                  max={PARAM_BOUNDS.grain_size[1]}
                  onChange={(v) => onManualChange('grain_size', v)}
                  onCommit={onCommit}
                />
              </>
            )}
            {activeTool === 'bloom' && (
              <SliderRow
                label="Bloom"
                value={effectiveParams.bloom}
                min={0}
                max={1}
                onChange={(v) => setEffective('bloom', v)}
                onCommit={onCommit}
              />
            )}
            {activeTool === 'halation' && (
              <SliderRow
                label="Halation"
                value={effectiveParams.halation}
                min={0}
                max={1}
                onChange={(v) => setEffective('halation', v)}
                onCommit={onCommit}
              />
            )}
            {activeTool === 'chromatic_aberration' && (
              <SliderRow
                label="Fringe"
                value={effectiveParams.chromatic_aberration}
                min={0}
                max={1}
                onChange={(v) => setEffective('chromatic_aberration', v)}
                onCommit={onCommit}
              />
            )}
            {activeTool === 'vignette' && (
              <SliderRow
                label="Vignette"
                value={effectiveParams.vignette}
                min={0}
                max={1}
                onChange={(v) => setEffective('vignette', v)}
                onCommit={onCommit}
              />
            )}
            {activeTool === 'glitch' && (
              <div className="flex flex-col gap-1">
                <SliderRow
                  label="Amount"
                  value={effectiveParams.glitch}
                  min={0}
                  max={1}
                  onChange={(v) => setEffective('glitch', v)}
                  onCommit={onCommit}
                />
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <SliderRow
                      label="Seed"
                      value={effectiveParams.glitch_seed}
                      min={PARAM_BOUNDS.glitch_seed[0]}
                      max={PARAM_BOUNDS.glitch_seed[1]}
                      step={0.01}
                      displayScale={100}
                      displayDecimals={0}
                      format={(v) => `${Math.round(v * 100)}`}
                      onChange={(v) => onManualChange('glitch_seed', v)}
                      onCommit={onCommit}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextSeed = Math.round(Math.random() * 100) / 100;
                      onManualChange('glitch_seed', nextSeed);
                      onCommit();
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-md border border-neutral-800 bg-neutral-900 px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-neutral-200 transition-colors hover:border-neutral-600 hover:bg-neutral-800 active:scale-95"
                    aria-label="Shuffle glitch pattern"
                    title="Randomize glitch tear pattern"
                  >
                    <Shuffle className="h-3 w-3" />
                    <span>Shuffle</span>
                  </button>
                </div>
              </div>
            )}
            {activeTool === 'rgb_split' && (
              <SliderRow
                label="RGB Split"
                value={effectiveParams.rgb_split}
                min={0}
                max={1}
                onChange={(v) => setEffective('rgb_split', v)}
                onCommit={onCommit}
              />
            )}
            {activeTool === 'scanlines' && (
              <SliderRow
                label="Scanlines"
                value={effectiveParams.scanlines}
                min={0}
                max={1}
                onChange={(v) => setEffective('scanlines', v)}
                onCommit={onCommit}
              />
            )}
            {activeTool === 'pixelate' && (
              <SliderRow
                label="Pixelate"
                value={effectiveParams.pixelate}
                min={0}
                max={1}
                onChange={(v) => setEffective('pixelate', v)}
                onCommit={onCommit}
              />
            )}
          </div>
        </>
      }
      headerSummary={
        activeCombo ? (
          <>
            <span className="font-medium uppercase tracking-wider text-neutral-200">
              {activeCombo.name}
            </span>
            <span className="ml-2 text-neutral-500">Tap again or customize</span>
          </>
        ) : activeEffectCount > 0 ? (
          <span className="text-neutral-300">
            Custom · {activeEffectCount} effect{activeEffectCount > 1 ? 's' : ''} active
          </span>
        ) : (
          'Tap an effect to preview · Or customize manually'
        )
      }
      categories={EFFECT_CATEGORIES.map((id) => ({ id, label: CATEGORY_LABELS[id] }))}
      selectedCategory={selectedCategory}
      onSelectCategory={setSelectedCategory}
      thumbnailUrl={thumbnailUrl}
      noneSelected={activeEffectComboId === null && activeEffectCount === 0}
      noneAlt="No effect"
      nonePlaceholder="None"
      onSelectNone={() => {
        onApplyEffectCombo(null);
        setExpanded(false);
      }}
      items={visiblePresets.map((preset) => ({
        id: preset.id,
        name: preset.name,
        previewSrc: effectThumbnails[preset.id] ?? thumbnailUrl,
        isActive: preset.id === activeEffectComboId,
      }))}
      onSelectItem={handleSelectItem}
      scrollLeftLabel="Scroll effects left"
      scrollRightLabel="Scroll effects right"
    />
  );
}
