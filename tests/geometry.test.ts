import { describe, expect, it } from 'vitest';
import {
  MIN_CROP_SIZE,
  computeAspectCrop,
  dragCropRect,
  getDisplayAspect,
  getLockedAspectRatio,
  getRotatedDimensions,
  isGeometryModified,
} from '../src/lib/geometry';
import { createDefaultGeometry } from '../src/types/studio';

describe('geometry module', () => {
  it('computes display aspect for 0/90/180/270 rotations', () => {
    expect(getDisplayAspect(3 / 2, 0)).toBeCloseTo(1.5, 4);
    expect(getDisplayAspect(3 / 2, 180)).toBeCloseTo(1.5, 4);
    expect(getDisplayAspect(3 / 2, 90)).toBeCloseTo(2 / 3, 4);
    expect(getDisplayAspect(3 / 2, 270)).toBeCloseTo(2 / 3, 4);
  });

  it('computes rotated dimensions including cropRect scale', () => {
    const g = createDefaultGeometry();
    g.rotation = 90;
    g.cropRect = { x: 0.25, y: 0, w: 0.5, h: 1 };
    expect(getRotatedDimensions(4000, 3000, g)).toEqual({ w: 1500, h: 4000 });
  });

  it('centers aspect crop rects inside [0..1]', () => {
    const squareFromLandscape = computeAspectCrop(1, 2);
    expect(squareFromLandscape.w).toBeCloseTo(0.5, 4);
    expect(squareFromLandscape.h).toBeCloseTo(1, 4);
    expect(squareFromLandscape.x).toBeCloseTo(0.25, 4);
    expect(squareFromLandscape.y).toBeCloseTo(0, 4);

    const squareFromPortrait = computeAspectCrop(1, 0.5);
    expect(squareFromPortrait.w).toBeCloseTo(1, 4);
    expect(squareFromPortrait.h).toBeCloseTo(0.5, 4);
    expect(squareFromPortrait.y).toBeCloseTo(0.25, 4);
  });

  it('clamps move drag inside [0..1]', () => {
    const moved = dragCropRect(
      { x: 0.2, y: 0.2, w: 0.5, h: 0.5 },
      'move',
      0.8,
      -0.8,
      'free',
      1
    );
    expect(moved).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
  });

  it('enforces MIN_CROP_SIZE during free resize', () => {
    const resized = dragCropRect(
      { x: 0.2, y: 0.2, w: 0.4, h: 0.4 },
      'se',
      -0.9,
      -0.9,
      'free',
      1
    );
    expect(resized.w).toBeCloseTo(MIN_CROP_SIZE, 4);
    expect(resized.h).toBeCloseTo(MIN_CROP_SIZE, 4);
  });

  it('preserves locked aspect ratio during corner drag', () => {
    const displayAspect = 3 / 2;
    const locked = getLockedAspectRatio('1:1')!;
    const resized = dragCropRect(
      { x: 0.1, y: 0.1, w: 0.5, h: 0.75 },
      'se',
      -0.2,
      -0.1,
      '1:1',
      displayAspect
    );
    const renderedAspect = (resized.w * displayAspect) / resized.h;
    expect(renderedAspect).toBeCloseTo(locked, 3);
    expect(resized.x + resized.w).toBeLessThanOrEqual(1 + 1e-6);
    expect(resized.y + resized.h).toBeLessThanOrEqual(1 + 1e-6);
  });

  it('detects modified geometry', () => {
    const g = createDefaultGeometry();
    expect(isGeometryModified(g)).toBe(false);
    expect(isGeometryModified({ ...g, flipX: true })).toBe(true);
    expect(isGeometryModified({ ...g, straighten: 0.5 })).toBe(true);
  });
});
