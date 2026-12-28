import { HSL_CHANNELS, HSL_INDEX, type HslChannel } from '../types/preset';
import type { EditState } from '../types/studio';
import { hasManualHslChannel } from '../lib/editMath';
import { SliderRow } from './SliderRow';

const HSL_SWATCHES: Record<HslChannel, string> = {
  red: '#ef4444',
  orange: '#f97316',
  yellow: '#eab308',
  green: '#22c55e',
  aqua: '#06b6d4',
  blue: '#3b82f6',
  purple: '#a855f7',
  magenta: '#ec4899',
};

interface HslControlsProps {
  editState: EditState;
  activeChannel: HslChannel;
  onSelectChannel: (channel: HslChannel) => void;
  onHslChange: (channel: HslChannel, index: 0 | 1 | 2, value: number) => void;
  onCommit: () => void;
}

export function HslControls({
  editState,
  activeChannel,
  onSelectChannel,
  onHslChange,
  onCommit,
}: HslControlsProps) {
  const hslTuple = editState.manualAdjustments.hsl?.[activeChannel] ?? [0, 0, 0];

  return (
    <div className="flex flex-col gap-1.5">
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {HSL_CHANNELS.map((channel) => {
          const active = channel === activeChannel;
          const edited = hasManualHslChannel(editState, channel);
          return (
            <button
              key={channel}
              type="button"
              onClick={() => onSelectChannel(channel)}
              className={`relative flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium capitalize ${
                active
                  ? 'border-neutral-200 bg-neutral-800 text-neutral-100'
                  : 'border-neutral-800 text-neutral-400'
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: HSL_SWATCHES[channel] }}
              />
              <span>{channel}</span>
              {edited && <span className="h-1 w-1 rounded-full bg-neutral-100" />}
            </button>
          );
        })}
      </div>
      <SliderRow
        label="Hue"
        value={hslTuple[HSL_INDEX.hue]}
        min={-1}
        max={1}
        onChange={(v) => onHslChange(activeChannel, HSL_INDEX.hue, v)}
        onCommit={onCommit}
      />
      <SliderRow
        label="Sat"
        value={hslTuple[HSL_INDEX.saturation]}
        min={-1}
        max={1}
        onChange={(v) => onHslChange(activeChannel, HSL_INDEX.saturation, v)}
        onCommit={onCommit}
      />
      <SliderRow
        label="Light"
        value={hslTuple[HSL_INDEX.lightness]}
        min={-1}
        max={1}
        onChange={(v) => onHslChange(activeChannel, HSL_INDEX.lightness, v)}
        onCommit={onCommit}
      />
    </div>
  );
}
