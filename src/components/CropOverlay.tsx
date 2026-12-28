import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { AspectRatioPreset, CropRect } from '../types/studio';
import { dragCropRect, type CropDragMode } from '../lib/geometry';

interface CropOverlayProps {
  cropRect: CropRect;
  aspectRatio: AspectRatioPreset;
  /** Width / height of the displayed (already rotated) image */
  displayAspect: number;
  onChange: (next: CropRect) => void;
  onCommit: () => void;
}

const CROP_HANDLES: Array<{
  mode: Exclude<CropDragMode, 'move'>;
  containerClass: string;
  barClass: string;
}> = [
  {
    mode: 'nw',
    containerClass: '-left-3 -top-3 h-8 w-8 cursor-nwse-resize',
    barClass: 'h-4 w-4 border-l-[3px] border-t-[3px] border-white',
  },
  {
    mode: 'ne',
    containerClass: '-right-3 -top-3 h-8 w-8 cursor-nesw-resize',
    barClass: 'h-4 w-4 border-r-[3px] border-t-[3px] border-white',
  },
  {
    mode: 'sw',
    containerClass: '-bottom-3 -left-3 h-8 w-8 cursor-nesw-resize',
    barClass: 'h-4 w-4 border-b-[3px] border-l-[3px] border-white',
  },
  {
    mode: 'se',
    containerClass: '-bottom-3 -right-3 h-8 w-8 cursor-nwse-resize',
    barClass: 'h-4 w-4 border-b-[3px] border-r-[3px] border-white',
  },
  {
    mode: 'n',
    containerClass: '-top-2.5 left-1/2 h-5 w-12 -translate-x-1/2 cursor-ns-resize',
    barClass: 'h-[3px] w-7 rounded-full bg-white/90',
  },
  {
    mode: 's',
    containerClass: '-bottom-2.5 left-1/2 h-5 w-12 -translate-x-1/2 cursor-ns-resize',
    barClass: 'h-[3px] w-7 rounded-full bg-white/90',
  },
  {
    mode: 'w',
    containerClass: '-left-2.5 top-1/2 h-12 w-5 -translate-y-1/2 cursor-ew-resize',
    barClass: 'h-7 w-[3px] rounded-full bg-white/90',
  },
  {
    mode: 'e',
    containerClass: '-right-2.5 top-1/2 h-12 w-5 -translate-y-1/2 cursor-ew-resize',
    barClass: 'h-7 w-[3px] rounded-full bg-white/90',
  },
];

export function CropOverlay({
  cropRect,
  aspectRatio,
  displayAspect,
  onChange,
  onCommit,
}: CropOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    mode: CropDragMode;
    startX: number;
    startY: number;
    startRect: CropRect;
    boxW: number;
    boxH: number;
  } | null>(null);

  const startDrag = (mode: CropDragMode) => (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...cropRect },
      boxW: rect.width,
      boxH: rect.height,
    };
  };

  const handleMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();

    const dx = (e.clientX - drag.startX) / drag.boxW;
    const dy = (e.clientY - drag.startY) / drag.boxH;
    onChange(dragCropRect(drag.startRect, drag.mode, dx, dy, aspectRatio, displayAspect));
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    dragRef.current = null;
    onCommit();
  };

  const leftPct = `${cropRect.x * 100}%`;
  const topPct = `${cropRect.y * 100}%`;
  const widthPct = `${cropRect.w * 100}%`;
  const heightPct = `${cropRect.h * 100}%`;

  const commonHandlers = {
    onPointerMove: handleMove,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
  };

  return (
    <div
      ref={containerRef}
      className="pointer-events-auto absolute inset-0 touch-none select-none overflow-hidden"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Dimmed exterior mask using box-shadow */}
      <div
        className="absolute cursor-move border border-white/90"
        style={{
          left: leftPct,
          top: topPct,
          width: widthPct,
          height: heightPct,
          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.62)',
        }}
        onPointerDown={startDrag('move')}
        {...commonHandlers}
      >
        {/* Rule-of-thirds grid lines */}
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute bottom-0 left-1/3 top-0 w-px bg-white/30" />
          <div className="absolute bottom-0 left-2/3 top-0 w-px bg-white/30" />
          <div className="absolute left-0 right-0 top-1/3 h-px bg-white/30" />
          <div className="absolute left-0 right-0 top-2/3 h-px bg-white/30" />
        </div>

        {CROP_HANDLES.map(({ mode, containerClass, barClass }) => (
          <div
            key={mode}
            className={`absolute flex items-center justify-center ${containerClass}`}
            onPointerDown={startDrag(mode)}
            {...commonHandlers}
          >
            <span className={barClass} />
          </div>
        ))}
      </div>
    </div>
  );
}
