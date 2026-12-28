import { EditableValue } from './EditableValue';

export interface SliderRowProps {
  label: string;
  labelClassName?: string;
  labelWidthClass?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Multiplier between internal value and displayed/typed number (default 100) */
  displayScale?: number;
  displayDecimals?: number;
  format?: (v: number) => string;
  ariaLabel?: string;
  onChange: (v: number) => void;
  onCommit: () => void;
}

export function SliderRow({
  label,
  labelClassName = 'text-neutral-300',
  labelWidthClass = 'w-20',
  value,
  min,
  max,
  step = 0.01,
  displayScale = 100,
  displayDecimals = 0,
  format = (v) => (v > 0 && min < 0 ? `+${Math.round(v * 100)}` : `${Math.round(v * 100)}`),
  ariaLabel,
  onChange,
  onCommit,
}: SliderRowProps) {
  const numericDisplay = Number((value * displayScale).toFixed(displayDecimals));
  const minDisplay = min * displayScale;
  const maxDisplay = max * displayScale;

  return (
    <div className="flex items-center gap-3">
      <span className={`${labelWidthClass} shrink-0 truncate text-[11px] font-medium ${labelClassName}`}>
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel ?? label}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        onPointerUp={onCommit}
        onTouchEnd={onCommit}
        onMouseUp={onCommit}
        className="editor-slider"
      />
      <EditableValue
        displayText={format(value)}
        numericValue={numericDisplay}
        min={minDisplay}
        max={maxDisplay}
        onApply={(typed) => {
          onChange(typed / displayScale);
          onCommit();
        }}
      />
    </div>
  );
}
