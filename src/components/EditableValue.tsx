import { useEffect, useRef, useState } from 'react';

interface EditableValueProps {
  /** Formatted string shown when not editing (e.g. "+25", "70%", "180°", "+0.50") */
  displayText: string;
  /** Numeric value shown in the input when editing starts */
  numericValue: number;
  min: number;
  max: number;
  /** Converts typed display number back to internal value */
  onApply: (typedNumber: number) => void;
  className?: string;
}

export function EditableValue({
  displayText,
  numericValue,
  min,
  max,
  onApply,
  className = '',
}: EditableValueProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const startEdit = () => {
    setDraft(String(numericValue));
    setEditing(true);
  };

  const commit = () => {
    const cleaned = draft.replace(/[%°+\s]/g, '');
    const parsed = parseFloat(cleaned);
    if (Number.isFinite(parsed)) {
      const clamped = parsed < min ? min : parsed > max ? max : parsed;
      onApply(clamped);
    }
    setEditing(false);
  };

  const cancel = () => {
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            commit();
          } else if (e.key === 'Escape') {
            cancel();
          }
        }}
        className={`h-6 w-12 shrink-0 rounded border border-neutral-500 bg-black px-1 text-right text-[11px] tabular-nums text-neutral-100 focus:outline-none ${className}`}
        aria-label="Enter value"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={startEdit}
      title="Click to type a value"
      className={`h-6 w-12 shrink-0 cursor-text rounded px-1 text-right text-[11px] tabular-nums text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-neutral-500 ${className}`}
    >
      {displayText}
    </button>
  );
}
