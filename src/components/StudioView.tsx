import { useEffect, useRef, useState } from 'react';
import { Check, ClipboardPaste, Copy, Plus, Settings, Trash2, X } from 'lucide-react';
import type { CopiedEdits, StudioPhoto } from '../types/studio';
import { hasPhotoEdits } from '../lib/studioLibrary';

interface StudioViewProps {
  photos: StudioPhoto[];
  copiedEdits: CopiedEdits | null;
  loadThumbnailBlob: (id: string) => Promise<Blob | undefined>;
  onImportFiles: (files: File[]) => Promise<void>;
  onOpenPhoto: (photo: StudioPhoto) => void;
  onDeletePhotos: (ids: string[]) => Promise<void>;
  onCopyEdits: (photo: StudioPhoto) => void;
  onPasteEdits: (ids: string[], includeBorder: boolean) => Promise<void>;
  onClearCopied: () => void;
  onOpenSettings: () => void;
}

function StudioThumbnail({
  photo,
  loadThumbnailBlob,
}: {
  photo: StudioPhoto;
  loadThumbnailBlob: (id: string) => Promise<Blob | undefined>;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    void (async () => {
      const blob = await loadThumbnailBlob(photo.id);
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo.id, loadThumbnailBlob]);

  return url ? (
    <img src={url} alt={photo.name} className="h-full w-full object-cover" loading="lazy" />
  ) : (
    <div className="h-full w-full animate-pulse bg-neutral-900" />
  );
}

export function StudioView({
  photos,
  copiedEdits,
  loadThumbnailBlob,
  onImportFiles,
  onOpenPhoto,
  onDeletePhotos,
  onCopyEdits,
  onPasteEdits,
  onClearCopied,
  onOpenSettings,
}: StudioViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [includeBorder, setIncludeBorder] = useState(false);
  const [importing, setImporting] = useState(false);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setImporting(true);
    try {
      await onImportFiles(Array.from(fileList));
    } finally {
      setImporting(false);
    }
  };

  const exitSelection = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };

  const selectedArray = Array.from(selectedIds);
  const singleSelected =
    selectedArray.length === 1 ? photos.find((p) => p.id === selectedArray[0]) ?? null : null;

  return (
    <div className="mx-auto flex h-full w-full max-w-5xl flex-col bg-black text-neutral-100">
      <header className="safe-top flex h-13 shrink-0 items-center justify-between border-b border-neutral-900 bg-[#0a0a0a] px-3">
        <h1 className="text-sm font-semibold uppercase tracking-[0.2em] text-neutral-100">
          Studio
        </h1>

        <div className="flex items-center gap-1.5">
          {photos.length > 0 && (
            <button
              type="button"
              onClick={() => (selecting ? exitSelection() : setSelecting(true))}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-300 active:bg-neutral-800"
            >
              {selecting ? 'Done' : 'Select'}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-md p-1.5 text-neutral-300 active:bg-neutral-800"
            aria-label="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="flex items-center gap-1 rounded-md bg-neutral-100 px-2.5 py-1.5 text-xs font-semibold text-black active:bg-neutral-300 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{importing ? 'Adding…' : 'Import'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {/* Copied edits banner */}
      {copiedEdits && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 bg-neutral-950 px-3 py-2 text-[11px]">
          <span className="text-neutral-300">
            Edits copied · Select photos to paste (crop untouched)
          </span>
          <div className="flex items-center gap-2">
            {copiedEdits.border.width > 0.001 && (
              <label className="flex items-center gap-1 text-neutral-400">
                <input
                  type="checkbox"
                  checked={includeBorder}
                  onChange={(e) => setIncludeBorder(e.target.checked)}
                  className="accent-neutral-100"
                />
                <span>Include border</span>
              </label>
            )}
            <button
              type="button"
              onClick={onClearCopied}
              className="rounded p-1 text-neutral-500 hover:text-neutral-200"
              aria-label="Clear copied edits"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Photo Grid */}
      <main className="flex-1 overflow-y-auto p-1">
        {photos.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="rounded-full border border-neutral-800 bg-neutral-950 p-4">
              <Plus className="h-6 w-6 text-neutral-400" />
            </div>
            <div>
              <p className="text-sm font-medium text-neutral-200">Your Studio is empty</p>
              <p className="mt-1 text-xs text-neutral-500">
                Import JPEG, PNG, or WebP photos. Everything stays privately on your device in IndexedDB.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-1 rounded-md bg-neutral-100 px-4 py-2 text-xs font-semibold text-black"
            >
              Import Photos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1 sm:grid-cols-4">
            {photos.map((photo) => {
              const isSelected = selectedIds.has(photo.id);
              const hasEdits = hasPhotoEdits(photo.editState);
              return (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => (selecting ? toggleSelect(photo.id) : onOpenPhoto(photo))}
                  className="group relative aspect-square overflow-hidden bg-neutral-950 focus:outline-none"
                >
                  <StudioThumbnail photo={photo} loadThumbnailBlob={loadThumbnailBlob} />
                  {hasEdits && !selecting && (
                    <span
                      className="absolute bottom-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-neutral-100 shadow"
                      title="Edited"
                    />
                  )}
                  {selecting && (
                    <div
                      className={`absolute inset-0 flex items-start justify-end p-1.5 ${
                        isSelected ? 'bg-black/35 ring-2 ring-inset ring-neutral-100' : 'bg-black/10'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                          isSelected
                            ? 'border-neutral-100 bg-neutral-100 text-black'
                            : 'border-white/70 bg-black/40'
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* Bottom selection toolbar */}
      {selecting && (
        <footer className="safe-bottom flex shrink-0 items-center justify-around border-t border-neutral-900 bg-[#0a0a0a] px-2 py-2.5">
          <button
            type="button"
            disabled={!singleSelected}
            onClick={() => {
              if (singleSelected) {
                onCopyEdits(singleSelected);
                setSelectedIds(new Set());
              }
            }}
            className="flex flex-col items-center gap-1 text-[10px] font-medium text-neutral-200 disabled:opacity-30"
          >
            <Copy className="h-4 w-4" />
            <span>Copy Edits</span>
          </button>

          <button
            type="button"
            disabled={!copiedEdits || selectedArray.length === 0}
            onClick={async () => {
              await onPasteEdits(selectedArray, includeBorder);
              exitSelection();
            }}
            className="flex flex-col items-center gap-1 text-[10px] font-medium text-neutral-200 disabled:opacity-30"
          >
            <ClipboardPaste className="h-4 w-4" />
            <span>Paste ({selectedArray.length})</span>
          </button>

          <button
            type="button"
            disabled={selectedArray.length === 0}
            onClick={async () => {
              await onDeletePhotos(selectedArray);
              exitSelection();
            }}
            className="flex flex-col items-center gap-1 text-[10px] font-medium text-red-400 disabled:opacity-30"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete ({selectedArray.length})</span>
          </button>
        </footer>
      )}
    </div>
  );
}
