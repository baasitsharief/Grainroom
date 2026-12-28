import { useMemo, useState } from 'react';
import { PRESET_CATEGORIES, type PresetCategory, type PresetV1 } from '../types/preset';
import { LookStripDrawer } from './LookStripDrawer';
import { SliderRow } from './SliderRow';

interface PresetStripProps {
  presets: PresetV1[];
  activePresetId: string | null;
  filterThumbnails: Record<string, string>;
  strength: number;
  thumbnailUrl: string | null;
  onSelectPreset: (preset: PresetV1 | null) => void;
  onStrengthChange: (value: number) => void;
  onStrengthCommit: () => void;
}

type CategoryFilter = 'all' | PresetCategory;

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: 'All',
  film: 'Film',
  cinematic: 'Cinema',
  moody: 'Moody',
  warm: 'Warm',
  clean: 'Clean',
  retro: 'Retro',
  glitch: 'Glitch',
  bw: 'B&W',
};

function approxCssFilter(preset: PresetV1): string {
  const p = preset.params;
  const bright = 1 + p.exposure * 0.25 + p.bloom * 0.1;
  const contrast = 1 + p.contrast * 0.35 + p.dehaze * 0.15;
  const sat = Math.max(0, 1 + p.saturation * 0.85 + p.vibrance * 0.45);
  const sepia = p.temperature > 0.15 ? Math.min(0.45, p.temperature * 0.8) : 0;
  const hue = p.temperature < -0.15 ? `${Math.round(p.temperature * 24)}deg` : '0deg';
  return `brightness(${bright.toFixed(2)}) contrast(${contrast.toFixed(2)}) saturate(${sat.toFixed(2)}) sepia(${sepia.toFixed(2)}) hue-rotate(${hue})`;
}

export function PresetStrip({
  presets,
  activePresetId,
  filterThumbnails,
  strength,
  thumbnailUrl,
  onSelectPreset,
  onStrengthChange,
  onStrengthCommit,
}: PresetStripProps) {
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');
  const [expanded, setExpanded] = useState(false);

  const activePreset = presets.find((p) => p.id === activePresetId) ?? null;

  const availableCategories = useMemo(() => {
    const present = new Set<PresetCategory>();
    for (const preset of presets) {
      if (preset.category) present.add(preset.category);
    }
    const list: CategoryFilter[] = ['all', ...PRESET_CATEGORIES.filter((c) => present.has(c))];
    return list.length > 2 ? list.map((id) => ({ id, label: CATEGORY_LABELS[id] })) : [];
  }, [presets]);

  const visiblePresets = useMemo(() => {
    if (selectedCategory === 'all') return presets;
    return presets.filter((p) => p.category === selectedCategory);
  }, [presets, selectedCategory]);

  const handleSelectItem = (id: string) => {
    const preset = presets.find((p) => p.id === id);
    if (!preset) return;
    if (activePresetId === preset.id) {
      setExpanded((prev) => !prev);
      return;
    }
    onSelectPreset(preset);
  };

  return (
    <LookStripDrawer
      expanded={expanded}
      onToggleExpanded={() => setExpanded((prev) => !prev)}
      showCustomizeToggle={activePreset !== null}
      drawerContent={
        activePreset ? (
          <SliderRow
            label="Strength"
            value={strength}
            min={0}
            max={1}
            format={(v) => `${Math.round(v * 100)}%`}
            ariaLabel="Filter strength"
            onChange={onStrengthChange}
            onCommit={onStrengthCommit}
          />
        ) : undefined
      }
      headerSummary={
        activePreset ? (
          <>
            <span className="font-medium uppercase tracking-wider text-neutral-200">
              {activePreset.name}
            </span>
            <span className="ml-2 text-neutral-500">
              {Math.round(strength * 100)}% · Tap again or customize
            </span>
          </>
        ) : (
          'Tap a filter to preview · Tap again to adjust strength'
        )
      }
      categories={availableCategories}
      selectedCategory={selectedCategory}
      onSelectCategory={setSelectedCategory}
      thumbnailUrl={thumbnailUrl}
      noneSelected={activePresetId === null}
      noneAlt="Original"
      nonePlaceholder="Orig"
      onSelectNone={() => {
        onSelectPreset(null);
        setExpanded(false);
      }}
      items={visiblePresets.map((preset) => {
        const webglPreview = filterThumbnails[preset.id];
        return {
          id: preset.id,
          name: preset.name,
          previewSrc: thumbnailUrl ? (webglPreview ?? thumbnailUrl) : null,
          cssFilter: webglPreview ? undefined : approxCssFilter(preset),
          badge: preset.source === 'ai_cached' ? 'AI' : undefined,
          isActive: preset.id === activePresetId,
        };
      })}
      onSelectItem={handleSelectItem}
      scrollLeftLabel="Scroll filters left"
      scrollRightLabel="Scroll filters right"
    />
  );
}
