import { useState } from 'react';
import { FolderDown, Loader2, Share2, X } from 'lucide-react';
import {
  defaultExportBaseName,
  sanitizeExportFileName,
  type ExportFormat,
  type ExportOutcome,
} from '../lib/imageUtils';
import { isTauriRuntime } from '../lib/secretStore';

interface ExportModalProps {
  photoName: string;
  onExport: (format: ExportFormat, quality: number, fileName: string) => Promise<ExportOutcome>;
  onClose: () => void;
}

export function ExportModal({ photoName, onExport, onClose }: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('image/jpeg');
  const [quality, setQuality] = useState(0.92);
  const [fileName, setFileName] = useState(() => defaultExportBaseName(photoName));
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const native = isTauriRuntime();
  const ext = format === 'image/png' ? 'png' : 'jpg';
  const resolvedFileName = sanitizeExportFileName(fileName, format, defaultExportBaseName(photoName));

  const handleRun = async () => {
    setExporting(true);
    setError(null);
    try {
      const outcome = await onExport(format, quality, resolvedFileName);
      if (outcome !== 'cancelled') {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-xl border border-neutral-800 bg-[#111111] p-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-wide text-neutral-100">Export Photo</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
            aria-label="Close export"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1 truncate text-[11px] text-neutral-500">Original: {photoName}</p>

        <div className="mt-4">
          <label htmlFor="export-file-name" className="block text-xs font-medium text-neutral-300">
            File name
          </label>
          <div className="mt-1.5 flex items-center rounded-md border border-neutral-800 bg-neutral-950 focus-within:border-neutral-500">
            <input
              id="export-file-name"
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder={defaultExportBaseName(photoName)}
              className="h-9 min-w-0 flex-1 bg-transparent px-3 text-xs text-neutral-100 placeholder:text-neutral-600 focus:outline-none"
            />
            <span className="shrink-0 border-l border-neutral-800 px-2.5 text-[11px] font-medium text-neutral-400">
              .{ext}
            </span>
          </div>
          <p className="mt-1 truncate text-[10px] text-neutral-500">Saves as {resolvedFileName}</p>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => setFormat('image/jpeg')}
            className={`flex-1 rounded-md border py-2 text-xs font-medium ${
              format === 'image/jpeg'
                ? 'border-neutral-100 bg-neutral-100 text-black'
                : 'border-neutral-800 bg-neutral-950 text-neutral-300'
            }`}
          >
            JPEG
          </button>
          <button
            type="button"
            onClick={() => setFormat('image/png')}
            className={`flex-1 rounded-md border py-2 text-xs font-medium ${
              format === 'image/png'
                ? 'border-neutral-100 bg-neutral-100 text-black'
                : 'border-neutral-800 bg-neutral-950 text-neutral-300'
            }`}
          >
            PNG
          </button>
        </div>

        {format === 'image/jpeg' && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-neutral-300">
              <span>Quality</span>
              <span className="tabular-nums text-neutral-400">{Math.round(quality * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1}
              step={0.01}
              value={quality}
              onChange={(e) => setQuality(parseFloat(e.target.value))}
              className="editor-slider mt-1"
            />
          </div>
        )}

        <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">
          {native
            ? 'Choose save folder and filename in the system picker. Renders full resolution on GPU; EXIF metadata is stripped.'
            : 'Renders full resolution on GPU (clamped to device WebGL2 limit). EXIF metadata is stripped for privacy.'}
        </p>

        {error && (
          <p className="mt-2 rounded bg-red-950/40 px-2 py-1 text-[11px] text-red-300">{error}</p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-neutral-800 px-3 py-2 text-xs text-neutral-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={exporting}
            className="flex items-center gap-1.5 rounded-md bg-neutral-100 px-4 py-2 text-xs font-semibold text-black disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : native ? (
              <FolderDown className="h-3.5 w-3.5" />
            ) : (
              <Share2 className="h-3.5 w-3.5" />
            )}
            <span>{exporting ? 'Rendering…' : native ? 'Save As…' : 'Save / Share'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
