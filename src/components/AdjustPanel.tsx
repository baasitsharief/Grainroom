import { useEffect, useState } from 'react';
import {
  Blend,
  CloudFog,
  Contrast,
  Crop,
  Droplets,
  Focus,
  Frame,
  Palette,
  Rainbow,
  SlidersHorizontal,
  Sun,
  Thermometer,
  User,
} from 'lucide-react';
import {
  PARAM_BOUNDS,
  createDefaultParams,
  type HslChannel,
  type NumericParamKey,
} from '../types/preset';
import type { BorderState, EditState, GeometryState } from '../types/studio';
import { hasAnyManualHsl, hasManualKey } from '../lib/editMath';
import { getDisplayAspect, isGeometryModified } from '../lib/geometry';
import { BorderControls } from './BorderControls';
import { CropControls } from './CropControls';
import { HorizontalScrollStrip } from './HorizontalScrollStrip';
import { HslControls } from './HslControls';
import { SliderRow } from './SliderRow';

const DEFAULT_PARAMS = createDefaultParams();

type ScalarToolKey = Exclude<NumericParamKey, 'preset_strength'>;
export type AdjustGroupId = 'all' | 'light' | 'color' | 'detail' | 'frame';
export type AdjustToolId =
  | 'exposure'
  | 'contrast'
  | 'tone'
  | 'fade'
  | 'wb'
  | 'saturation'
  | 'vibrance'
  | 'skin_tone'
  | 'split_tone'
  | 'hsl'
  | 'detail'
  | 'dehaze'
  | 'crop'
  | 'border';

interface AdjustPanelProps {
  editState: EditState;
  imageAspect: number;
  activeTool: AdjustToolId;
  onActiveToolChange: (tool: AdjustToolId) => void;
  onManualChange: (key: ScalarToolKey, value: number) => void;
  onHslChange: (channel: HslChannel, index: 0 | 1 | 2, value: number) => void;
  onGeometryPreview: (patch: Partial<GeometryState>) => void;
  onGeometryDiscrete: (patch: Partial<GeometryState>) => void;
  onBorderPreview: (patch: Partial<BorderState>) => void;
  onCommit: () => void;
}

const TOOL_GROUPS: Array<{
  id: AdjustGroupId;
  label: string;
  tools: Array<{ id: AdjustToolId; label: string; icon: typeof Sun }>;
}> = [
  {
    id: 'light',
    label: 'Light',
    tools: [
      { id: 'exposure', label: 'Exposure', icon: Sun },
      { id: 'contrast', label: 'Contrast', icon: Contrast },
      { id: 'tone', label: 'Tone', icon: SlidersHorizontal },
      { id: 'fade', label: 'Fade', icon: Blend },
    ],
  },
  {
    id: 'color',
    label: 'Color',
    tools: [
      { id: 'wb', label: 'Balance', icon: Thermometer },
      { id: 'saturation', label: 'Sat', icon: Droplets },
      { id: 'vibrance', label: 'Vibrance', icon: Rainbow },
      { id: 'skin_tone', label: 'Skin', icon: User },
      { id: 'split_tone', label: 'Split', icon: Palette },
      { id: 'hsl', label: 'HSL', icon: Palette },
    ],
  },
  {
    id: 'detail',
    label: 'Detail',
    tools: [
      { id: 'detail', label: 'Clarity', icon: Focus },
      { id: 'dehaze', label: 'Dehaze', icon: CloudFog },
    ],
  },
  {
    id: 'frame',
    label: 'Frame',
    tools: [
      { id: 'crop', label: 'Crop', icon: Crop },
      { id: 'border', label: 'Border', icon: Frame },
    ],
  },
];

function findGroupForTool(toolId: AdjustToolId): AdjustGroupId {
  for (const group of TOOL_GROUPS) {
    if (group.tools.some((t) => t.id === toolId)) return group.id;
  }
  return 'light';
}

export function AdjustPanel({
  editState,
  imageAspect,
  activeTool,
  onActiveToolChange,
  onManualChange,
  onHslChange,
  onGeometryPreview,
  onGeometryDiscrete,
  onBorderPreview,
  onCommit,
}: AdjustPanelProps) {
  const [activeHslChannel, setActiveHslChannel] = useState<HslChannel>('orange');
  const [activeGroup, setActiveGroup] = useState<AdjustGroupId>('all');

  useEffect(() => {
    setActiveGroup((prev) => (prev === 'all' ? 'all' : findGroupForTool(activeTool)));
  }, [activeTool]);

  const manual = editState.manualAdjustments;
  const geometry = editState.geometry;
  const border = editState.border;

  const toolActiveMap: Record<AdjustToolId, boolean> = {
    exposure: hasManualKey(editState, 'exposure'),
    contrast: hasManualKey(editState, 'contrast'),
    tone: hasManualKey(editState, 'highlights') || hasManualKey(editState, 'shadows'),
    fade: hasManualKey(editState, 'fade'),
    wb: hasManualKey(editState, 'temperature') || hasManualKey(editState, 'tint'),
    saturation: hasManualKey(editState, 'saturation'),
    vibrance: hasManualKey(editState, 'vibrance'),
    skin_tone: hasManualKey(editState, 'skin_tone'),
    split_tone:
      hasManualKey(editState, 'split_tone_shadow_sat') ||
      hasManualKey(editState, 'split_tone_highlight_sat'),
    hsl: hasAnyManualHsl(editState),
    detail: hasManualKey(editState, 'sharpen') || hasManualKey(editState, 'clarity'),
    dehaze: hasManualKey(editState, 'dehaze'),
    crop: isGeometryModified(geometry),
    border: border.width > 0.001,
  };

  const allTools = TOOL_GROUPS.flatMap((grp) => grp.tools);
  const visibleTools =
    activeGroup === 'all'
      ? allTools
      : (TOOL_GROUPS.find((grp) => grp.id === activeGroup)?.tools ?? allTools);
  const rotatedAspect = getDisplayAspect(imageAspect, geometry.rotation);

  const handleSelectGroup = (groupId: AdjustGroupId) => {
    setActiveGroup(groupId);
    if (groupId === 'all') return;
    const targetGroup = TOOL_GROUPS.find((grp) => grp.id === groupId);
    if (targetGroup && !targetGroup.tools.some((t) => t.id === activeTool)) {
      onActiveToolChange(targetGroup.tools[0].id);
    }
  };

  return (
    <div className="flex flex-col gap-2 px-3 py-2.5">
      {/* Active slider tray */}
      <div className="flex min-h-[68px] flex-col justify-center gap-1 rounded-lg bg-neutral-950/80 px-3 py-2">
        {activeTool === 'exposure' && (
          <SliderRow
            label="Exposure"
            value={manual.exposure ?? DEFAULT_PARAMS.exposure}
            min={PARAM_BOUNDS.exposure[0]}
            max={PARAM_BOUNDS.exposure[1]}
            displayScale={1}
            displayDecimals={2}
            format={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`}
            onChange={(v) => onManualChange('exposure', v)}
            onCommit={onCommit}
          />
        )}
        {activeTool === 'contrast' && (
          <SliderRow
            label="Contrast"
            value={manual.contrast ?? 0}
            min={-1}
            max={1}
            onChange={(v) => onManualChange('contrast', v)}
            onCommit={onCommit}
          />
        )}
        {activeTool === 'tone' && (
          <>
            <SliderRow
              label="Highlights"
              value={manual.highlights ?? 0}
              min={-1}
              max={1}
              onChange={(v) => onManualChange('highlights', v)}
              onCommit={onCommit}
            />
            <SliderRow
              label="Shadows"
              value={manual.shadows ?? 0}
              min={-1}
              max={1}
              onChange={(v) => onManualChange('shadows', v)}
              onCommit={onCommit}
            />
          </>
        )}
        {activeTool === 'wb' && (
          <>
            <SliderRow
              label="Temp"
              value={manual.temperature ?? 0}
              min={-1}
              max={1}
              onChange={(v) => onManualChange('temperature', v)}
              onCommit={onCommit}
            />
            <SliderRow
              label="Tint"
              value={manual.tint ?? 0}
              min={-1}
              max={1}
              onChange={(v) => onManualChange('tint', v)}
              onCommit={onCommit}
            />
          </>
        )}
        {activeTool === 'saturation' && (
          <SliderRow
            label="Saturation"
            value={manual.saturation ?? 0}
            min={-1}
            max={1}
            onChange={(v) => onManualChange('saturation', v)}
            onCommit={onCommit}
          />
        )}
        {activeTool === 'vibrance' && (
          <SliderRow
            label="Vibrance"
            value={manual.vibrance ?? 0}
            min={-1}
            max={1}
            onChange={(v) => onManualChange('vibrance', v)}
            onCommit={onCommit}
          />
        )}
        {activeTool === 'detail' && (
          <>
            <SliderRow
              label="Sharpen"
              value={manual.sharpen ?? 0}
              min={0}
              max={1}
              onChange={(v) => onManualChange('sharpen', v)}
              onCommit={onCommit}
            />
            <SliderRow
              label="Clarity"
              value={manual.clarity ?? 0}
              min={-1}
              max={1}
              onChange={(v) => onManualChange('clarity', v)}
              onCommit={onCommit}
            />
          </>
        )}
        {activeTool === 'dehaze' && (
          <SliderRow
            label="Dehaze"
            value={manual.dehaze ?? 0}
            min={-1}
            max={1}
            onChange={(v) => onManualChange('dehaze', v)}
            onCommit={onCommit}
          />
        )}
        {activeTool === 'fade' && (
          <SliderRow
            label="Fade"
            value={manual.fade ?? 0}
            min={0}
            max={1}
            onChange={(v) => onManualChange('fade', v)}
            onCommit={onCommit}
          />
        )}
        {activeTool === 'skin_tone' && (
          <SliderRow
            label="Skin Tone"
            value={manual.skin_tone ?? 0}
            min={-1}
            max={1}
            onChange={(v) => onManualChange('skin_tone', v)}
            onCommit={onCommit}
          />
        )}
        {activeTool === 'split_tone' && (
          <>
            <SliderRow
              label="Shadow Amt"
              value={manual.split_tone_shadow_sat ?? 0}
              min={0}
              max={1}
              onChange={(v) => onManualChange('split_tone_shadow_sat', v)}
              onCommit={onCommit}
            />
            <SliderRow
              label="Shadow Hue"
              value={manual.split_tone_shadow_hue ?? DEFAULT_PARAMS.split_tone_shadow_hue}
              min={PARAM_BOUNDS.split_tone_shadow_hue[0]}
              max={PARAM_BOUNDS.split_tone_shadow_hue[1]}
              displayScale={360}
              displayDecimals={0}
              format={(v) => `${Math.round(v * 360)}°`}
              onChange={(v) => onManualChange('split_tone_shadow_hue', v)}
              onCommit={onCommit}
            />
            <SliderRow
              label="Highlt Amt"
              value={manual.split_tone_highlight_sat ?? DEFAULT_PARAMS.split_tone_highlight_sat}
              min={PARAM_BOUNDS.split_tone_highlight_sat[0]}
              max={PARAM_BOUNDS.split_tone_highlight_sat[1]}
              onChange={(v) => onManualChange('split_tone_highlight_sat', v)}
              onCommit={onCommit}
            />
            <SliderRow
              label="Highlt Hue"
              value={manual.split_tone_highlight_hue ?? DEFAULT_PARAMS.split_tone_highlight_hue}
              min={PARAM_BOUNDS.split_tone_highlight_hue[0]}
              max={PARAM_BOUNDS.split_tone_highlight_hue[1]}
              displayScale={360}
              displayDecimals={0}
              format={(v) => `${Math.round(v * 360)}°`}
              onChange={(v) => onManualChange('split_tone_highlight_hue', v)}
              onCommit={onCommit}
            />
          </>
        )}
        {activeTool === 'hsl' && (
          <HslControls
            editState={editState}
            activeChannel={activeHslChannel}
            onSelectChannel={setActiveHslChannel}
            onHslChange={onHslChange}
            onCommit={onCommit}
          />
        )}
        {activeTool === 'crop' && (
          <CropControls
            geometry={geometry}
            rotatedAspect={rotatedAspect}
            onGeometryPreview={onGeometryPreview}
            onGeometryDiscrete={onGeometryDiscrete}
            onCommit={onCommit}
          />
        )}
        {activeTool === 'border' && (
          <BorderControls border={border} onBorderPreview={onBorderPreview} onCommit={onCommit} />
        )}
      </div>

      {/* Category pill switcher (All · Light · Color · Detail · Frame) */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-0.5 pb-0.5">
        <button
          type="button"
          onClick={() => handleSelectGroup('all')}
          className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider transition-colors ${
            activeGroup === 'all'
              ? 'border-neutral-200 bg-neutral-100 text-black'
              : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
          }`}
        >
          <span>All</span>
          {allTools.some((t) => toolActiveMap[t.id]) && (
            <span
              className={`h-1 w-1 rounded-full ${
                activeGroup === 'all' ? 'bg-black' : 'bg-neutral-100'
              }`}
            />
          )}
        </button>
        {TOOL_GROUPS.map((group) => {
          const isSelected = activeGroup === group.id;
          const groupEdited = group.tools.some((t) => toolActiveMap[t.id]);
          return (
            <button
              key={group.id}
              type="button"
              onClick={() => handleSelectGroup(group.id)}
              className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider transition-colors ${
                isSelected
                  ? 'border-neutral-200 bg-neutral-100 text-black'
                  : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
              }`}
            >
              <span>{group.label}</span>
              {groupEdited && (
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

      {/* Tool selector for active group */}
      <HorizontalScrollStrip
        scrollStep={220}
        buttonHeightClass="h-12"
        scrollContainerClassName="gap-1 pb-1"
        leftLabel="Scroll tools left"
        rightLabel="Scroll tools right"
      >
        {visibleTools.map(({ id, label, icon: Icon }) => {
          const isActive = activeTool === id;
          const isEdited = toolActiveMap[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => onActiveToolChange(id)}
              className={`relative flex min-w-[58px] shrink-0 flex-col items-center gap-1 rounded-md px-2 py-1.5 ${
                isActive ? 'bg-neutral-900 text-neutral-100' : 'text-neutral-400 active:bg-neutral-900/60'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="text-[10px] font-medium tracking-wide">{label}</span>
              <span
                className={`h-1 w-1 rounded-full ${isEdited ? 'bg-neutral-100' : 'bg-transparent'}`}
              />
            </button>
          );
        })}
      </HorizontalScrollStrip>
    </div>
  );
}
