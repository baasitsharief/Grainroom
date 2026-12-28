import { FlipHorizontal2, FlipVertical2, RotateCw } from 'lucide-react';
import type { GeometryState } from '../types/studio';
import { ASPECT_PRESETS, MIN_CROP_SIZE, computeAspectCrop } from '../lib/geometry';
import { SliderRow } from './SliderRow';

interface CropControlsProps {
  geometry: GeometryState;
  rotatedAspect: number;
  onGeometryPreview: (patch: Partial<GeometryState>) => void;
  onGeometryDiscrete: (patch: Partial<GeometryState>) => void;
  onCommit: () => void;
}

export function CropControls({
  geometry,
  rotatedAspect,
  onGeometryPreview,
  onGeometryDiscrete,
  onCommit,
}: CropControlsProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
        {ASPECT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              const cropRect =
                preset.id === 'original' || preset.id === 'free'
                  ? preset.id === 'original'
                    ? { x: 0, y: 0, w: 1, h: 1 }
                    : geometry.cropRect
                  : computeAspectCrop(preset.ratio ?? rotatedAspect, rotatedAspect);
              onGeometryDiscrete({ aspectRatio: preset.id, cropRect });
            }}
            className={`shrink-0 rounded border px-2 py-1 text-[10px] font-medium ${
              geometry.aspectRatio === preset.id
                ? 'border-neutral-100 bg-neutral-100 text-black'
                : 'border-neutral-800 text-neutral-300'
            }`}
          >
            {preset.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() =>
            onGeometryDiscrete({
              rotation: ((geometry.rotation + 90) % 360) as 0 | 90 | 180 | 270,
            })
          }
          className="flex shrink-0 items-center gap-1 rounded border border-neutral-800 px-2 py-1 text-[10px] text-neutral-300"
          title="Rotate 90°"
        >
          <RotateCw className="h-3 w-3" />
          <span>90°</span>
        </button>
        <button
          type="button"
          onClick={() => onGeometryDiscrete({ flipX: !geometry.flipX })}
          className={`rounded border p-1 ${
            geometry.flipX
              ? 'border-neutral-100 bg-neutral-100 text-black'
              : 'border-neutral-800 text-neutral-300'
          }`}
          title="Flip horizontal"
        >
          <FlipHorizontal2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onGeometryDiscrete({ flipY: !geometry.flipY })}
          className={`rounded border p-1 ${
            geometry.flipY
              ? 'border-neutral-100 bg-neutral-100 text-black'
              : 'border-neutral-800 text-neutral-300'
          }`}
          title="Flip vertical"
        >
          <FlipVertical2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {geometry.aspectRatio === 'free' && (
        <>
          <SliderRow
            label="Crop W"
            value={geometry.cropRect.w}
            min={MIN_CROP_SIZE}
            max={1}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(w) =>
              onGeometryPreview({
                cropRect: {
                  ...geometry.cropRect,
                  w,
                  x: Math.min(geometry.cropRect.x, 1 - w),
                },
              })
            }
            onCommit={onCommit}
          />
          <SliderRow
            label="Crop H"
            value={geometry.cropRect.h}
            min={MIN_CROP_SIZE}
            max={1}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(h) =>
              onGeometryPreview({
                cropRect: {
                  ...geometry.cropRect,
                  h,
                  y: Math.min(geometry.cropRect.y, 1 - h),
                },
              })
            }
            onCommit={onCommit}
          />
        </>
      )}
      <SliderRow
        label="Straighten"
        value={geometry.straighten}
        min={-25}
        max={25}
        step={0.1}
        displayScale={1}
        displayDecimals={1}
        format={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}°`}
        onChange={(v) => onGeometryPreview({ straighten: v })}
        onCommit={onCommit}
      />
      <SliderRow
        label="Skew X"
        value={geometry.perspectiveX}
        min={-1}
        max={1}
        onChange={(v) => onGeometryPreview({ perspectiveX: v })}
        onCommit={onCommit}
      />
      <SliderRow
        label="Skew Y"
        value={geometry.perspectiveY}
        min={-1}
        max={1}
        onChange={(v) => onGeometryPreview({ perspectiveY: v })}
        onCommit={onCommit}
      />
    </div>
  );
}
