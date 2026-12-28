import type { BorderState, HexColor } from '../types/studio';
import { SliderRow } from './SliderRow';

const BORDER_COLORS: readonly HexColor[] = [
  '#ffffff',
  '#f5f0e6',
  '#000000',
  '#1c1917',
  '#d4d4d4',
];

interface BorderControlsProps {
  border: BorderState;
  onBorderPreview: (patch: Partial<BorderState>) => void;
  onCommit: () => void;
}

export function BorderControls({ border, onBorderPreview, onCommit }: BorderControlsProps) {
  return (
    <div className="flex flex-col gap-2">
      <SliderRow
        label="Thickness"
        value={border.width}
        min={0}
        max={0.12}
        step={0.002}
        displayScale={1000}
        displayDecimals={0}
        format={(v) => `${Math.round(v * 1000)}`}
        onChange={(v) => onBorderPreview({ width: v })}
        onCommit={onCommit}
      />
      <div className="flex items-center gap-2 pl-20">
        {BORDER_COLORS.map((hex) => (
          <button
            key={hex}
            type="button"
            onClick={() => {
              onBorderPreview({ color: hex });
              onCommit();
            }}
            className={`h-6 w-6 rounded-full border ${
              border.color.toLowerCase() === hex
                ? 'border-amber-400 ring-2 ring-amber-400/40'
                : 'border-neutral-600'
            }`}
            style={{ backgroundColor: hex }}
            aria-label={`Border color ${hex}`}
          />
        ))}
      </div>
    </div>
  );
}
