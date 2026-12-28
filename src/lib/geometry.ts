import { clamp } from '../types/preset';
import type { AspectRatioPreset, CropRect, GeometryState } from '../types/studio';

export const MIN_CROP_SIZE = 0.15;

export type CropDragMode =
  | 'move'
  | 'n'
  | 's'
  | 'e'
  | 'w'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se';

export const ASPECT_PRESETS: ReadonlyArray<{
  id: AspectRatioPreset;
  label: string;
  ratio: number | null;
}> = [
  { id: 'original', label: 'Orig', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: 'free', label: 'Free', ratio: null },
];

export function getLockedAspectRatio(aspectRatio: AspectRatioPreset): number | null {
  const preset = ASPECT_PRESETS.find((p) => p.id === aspectRatio);
  return preset?.ratio ?? null;
}

export function getDisplayAspect(
  imageAspect: number,
  rotation: GeometryState['rotation']
): number {
  const safe = Math.max(imageAspect, 0.01);
  return rotation === 90 || rotation === 270 ? 1 / safe : safe;
}

export function getRotatedDimensions(
  srcW: number,
  srcH: number,
  geometry: GeometryState
): { w: number; h: number } {
  const isRotated = geometry.rotation === 90 || geometry.rotation === 270;
  const baseW = isRotated ? srcH : srcW;
  const baseH = isRotated ? srcW : srcH;
  return {
    w: Math.max(1, Math.round(baseW * geometry.cropRect.w)),
    h: Math.max(1, Math.round(baseH * geometry.cropRect.h)),
  };
}

export function computeAspectCrop(ratio: number, imgAspect: number): CropRect {
  const safeRatio = Math.max(ratio, 0.01);
  const safeAspect = Math.max(imgAspect, 0.01);
  let w = 1;
  let h = 1;
  if (safeAspect > safeRatio) {
    w = safeRatio / safeAspect;
  } else {
    h = safeAspect / safeRatio;
  }
  return {
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  };
}

export function isGeometryModified(g: GeometryState): boolean {
  return (
    g.aspectRatio !== 'original' ||
    g.rotation !== 0 ||
    g.flipX ||
    g.flipY ||
    Math.abs(g.straighten) > 0.01 ||
    Math.abs(g.perspectiveX) > 0.005 ||
    Math.abs(g.perspectiveY) > 0.005
  );
}

/**
 * Computes the next normalized crop rectangle for a drag gesture, enforcing
 * MIN_CROP_SIZE, [0..1] containment, and optional aspect-ratio locking.
 */
export function dragCropRect(
  startRect: CropRect,
  mode: CropDragMode,
  dx: number,
  dy: number,
  aspectRatio: AspectRatioPreset,
  displayAspect: number,
  minSize: number = MIN_CROP_SIZE
): CropRect {
  if (mode === 'move') {
    return {
      x: clamp(startRect.x + dx, 0, 1 - startRect.w),
      y: clamp(startRect.y + dy, 0, 1 - startRect.h),
      w: startRect.w,
      h: startRect.h,
    };
  }

  let left = startRect.x;
  let right = startRect.x + startRect.w;
  let top = startRect.y;
  let bottom = startRect.y + startRect.h;

  if (mode.includes('w')) left = clamp(startRect.x + dx, 0, right - minSize);
  if (mode.includes('e')) right = clamp(startRect.x + startRect.w + dx, left + minSize, 1);
  if (mode.includes('n')) top = clamp(startRect.y + dy, 0, bottom - minSize);
  if (mode.includes('s')) bottom = clamp(startRect.y + startRect.h + dy, top + minSize, 1);

  const lockedRatio = getLockedAspectRatio(aspectRatio);
  const normRatio = lockedRatio ? lockedRatio / Math.max(displayAspect, 0.01) : null;

  if (normRatio) {
    let w = right - left;
    let h = bottom - top;

    const driveByWidth =
      mode === 'e' || mode === 'w' || mode.includes('w') || mode.includes('e');
    if (driveByWidth && mode !== 'n' && mode !== 's') {
      h = w / normRatio;
    } else {
      w = h * normRatio;
    }

    const anchorRight = mode.includes('w');
    const anchorBottom = mode.includes('n');

    const maxW = anchorRight ? right : 1 - left;
    const maxH = anchorBottom ? bottom : 1 - top;

    if (w > maxW) {
      w = maxW;
      h = w / normRatio;
    }
    if (h > maxH) {
      h = maxH;
      w = h * normRatio;
    }
    if (w < minSize) {
      w = minSize;
      h = w / normRatio;
    }
    if (h < minSize) {
      h = minSize;
      w = h * normRatio;
    }

    if (w > 1) {
      w = 1;
      h = w / normRatio;
    }
    if (h > 1) {
      h = 1;
      w = h * normRatio;
    }

    left = anchorRight ? right - w : left;
    top = anchorBottom ? bottom - h : top;
    left = clamp(left, 0, 1 - w);
    top = clamp(top, 0, 1 - h);

    return { x: left, y: top, w, h };
  }

  return {
    x: left,
    y: top,
    w: Math.max(minSize, right - left),
    h: Math.max(minSize, bottom - top),
  };
}
