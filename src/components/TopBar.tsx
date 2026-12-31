import { ChevronLeft, Download, Redo2, RotateCcw, Settings, Undo2 } from 'lucide-react';

interface TopBarProps {
  canUndo: boolean;
  canRedo: boolean;
  onBack: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onSettings: () => void;
  onExport: () => void;
}

export function TopBar({
  canUndo,
  canRedo,
  onBack,
  onUndo,
  onRedo,
  onReset,
  onSettings,
  onExport,
}: TopBarProps) {
  return (
    <header className="safe-top shrink-0 border-b border-neutral-900 bg-[#0a0a0a]">
      <div className="flex h-14 items-center justify-between px-2">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-0.5 rounded-md px-2 py-2 text-xs font-medium text-neutral-200 active:bg-neutral-800"
          aria-label="Back to Studio"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Studio</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="flex flex-col items-center rounded-md p-2 text-neutral-200 disabled:opacity-30 active:bg-neutral-800"
            aria-label="Undo"
            title="Undo"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="flex flex-col items-center rounded-md p-2 text-neutral-200 disabled:opacity-30 active:bg-neutral-800"
            aria-label="Redo"
            title="Redo"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onReset}
            className="flex items-center gap-1 rounded-md p-2 text-[11px] font-medium text-neutral-300 active:bg-neutral-800"
            aria-label="Reset all edits"
            title="Reset all edits"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onSettings}
            className="rounded-md p-2 text-neutral-300 active:bg-neutral-800"
            aria-label="Settings"
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onExport}
            className="flex items-center gap-1 rounded-md bg-neutral-100 px-3 py-2 text-xs font-semibold text-black active:bg-neutral-300"
            aria-label="Save or Export"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>
        </div>
      </div>
    </header>
  );
}
