import { useCallback, useEffect, useState } from 'react';
import bundledRaw from './presets/bundled.json';
import type { PresetV1 } from './types/preset';
import type { CopiedEdits, EditState, StudioPhoto } from './types/studio';
import { createStudioLibrary, formatImportFailureMessage } from './lib/studioLibrary';
import {
  GEMINI_API_KEY_NAME,
  createSecretStore,
  isTauriRuntime,
  setBrowserSessionOnlyPref,
} from './lib/secretStore';
import { StudioView } from './components/StudioView';
import { EditorView } from './components/EditorView';
import { SettingsModal } from './components/SettingsModal';

const BUNDLED_PRESETS = bundledRaw as PresetV1[];
const library = createStudioLibrary();
const secretStore = createSecretStore();

export default function App() {
  const [photos, setPhotos] = useState<StudioPhoto[]>([]);
  const [storedPresets, setStoredPresets] = useState<PresetV1[]>([]);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const [copiedEdits, setCopiedEdits] = useState<CopiedEdits | null>(null);
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [{ photos: loadedPhotos, storedPresets: loadedPresets }, savedKey] = await Promise.all([
        library.load(),
        secretStore.get(GEMINI_API_KEY_NAME),
      ]);
      setPhotos(loadedPhotos);
      setStoredPresets(loadedPresets);
      setGeminiApiKey(savedKey);
    })();
  }, []);

  const activePhoto = activePhotoId
    ? photos.find((p) => p.id === activePhotoId) ?? null
    : null;

  const loadThumbnailBlob = useCallback((id: string) => library.getThumbnailBlob(id), []);
  const loadPhotoBlob = useCallback((id: string) => library.getPhotoBlob(id), []);
  const persistEditState = useCallback(
    (id: string, editState: EditState) => library.updatePhotoEditState(id, editState).then(() => undefined),
    []
  );

  const handleImportFiles = async (files: File[]) => {
    setImportError(null);
    const { added, failed, skipped } = await library.importFilesWithReport(files);
    if (added.length > 0) {
      setPhotos((prev) => [...added, ...prev]);
    }
    const message = formatImportFailureMessage(failed, added.length === 0 ? skipped : 0);
    if (message) {
      setImportError(message);
    }
  };

  const handleDeletePhotos = async (ids: string[]) => {
    await library.deletePhotos(ids);
    const idSet = new Set(ids);
    setPhotos((prev) => prev.filter((p) => !idSet.has(p.id)));
    if (activePhotoId && idSet.has(activePhotoId)) {
      setActivePhotoId(null);
    }
  };

  const handleCopyEdits = (photo: StudioPhoto) => {
    setCopiedEdits(library.copyEdits(photo));
  };

  const handlePasteEdits = async (ids: string[], includeBorder: boolean) => {
    if (!copiedEdits) return;
    const updated = await library.pasteEdits(photos, ids, copiedEdits, includeBorder);
    const map = new Map(updated.map((u) => [u.id, u]));
    setPhotos((prev) => prev.map((p) => map.get(p.id) ?? p));
  };

  const handleBackFromEditor = (updatedEditState: EditState) => {
    if (activePhotoId) {
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === activePhotoId
            ? { ...p, editState: updatedEditState, updatedAt: Date.now() }
            : p
        )
      );
    }
    setActivePhotoId(null);
  };

  const handleSavePreset = async (preset: PresetV1) => {
    await library.savePreset(preset);
    setStoredPresets((prev) => {
      const filtered = prev.filter((p) => p.id !== preset.id);
      return [preset, ...filtered];
    });
  };

  const handleDeletePreset = async (id: string) => {
    await library.deletePreset(id);
    setStoredPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const handleExportBackup = () => {
    library.exportBackup(storedPresets);
  };

  const handleImportBackup = async (file: File) => {
    const refreshed = await library.importBackup(file);
    setStoredPresets(refreshed);
  };

  const handleSaveApiKey = (key: string, sessionOnly?: boolean) => {
    const trimmed = key.trim();
    if (!isTauriRuntime() && typeof sessionOnly === 'boolean') {
      setBrowserSessionOnlyPref(sessionOnly);
    }
    setGeminiApiKey(trimmed);
    void secretStore.set(GEMINI_API_KEY_NAME, trimmed);
  };

  return (
    <div className="h-full w-full bg-black">
      {activePhoto ? (
        <EditorView
          photo={activePhoto}
          bundledPresets={BUNDLED_PRESETS}
          storedPresets={storedPresets}
          geminiApiKey={geminiApiKey}
          loadPhotoBlob={loadPhotoBlob}
          loadThumbnailBlob={loadThumbnailBlob}
          onPersistEditState={persistEditState}
          onBack={handleBackFromEditor}
          onSavePreset={handleSavePreset}
          onDeletePreset={handleDeletePreset}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onOpenSettings={() => setShowSettings(true)}
        />
      ) : (
        <StudioView
          photos={photos}
          copiedEdits={copiedEdits}
          importError={importError}
          loadThumbnailBlob={loadThumbnailBlob}
          onImportFiles={handleImportFiles}
          onDismissImportError={() => setImportError(null)}
          onOpenPhoto={(photo) => setActivePhotoId(photo.id)}
          onDeletePhotos={handleDeletePhotos}
          onCopyEdits={handleCopyEdits}
          onPasteEdits={handlePasteEdits}
          onClearCopied={() => setCopiedEdits(null)}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      {showSettings && (
        <SettingsModal
          initialApiKey={geminiApiKey}
          onSaveApiKey={handleSaveApiKey}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
