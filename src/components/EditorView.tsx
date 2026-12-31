import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Layers, SlidersHorizontal, Sparkles, Wand2 } from 'lucide-react';
import type { PresetV1 } from '../types/preset';
import type { EditState, StudioPhoto } from '../types/studio';
import { createEditSession, type EditSession, type EditSessionSnapshot } from '../lib/editSession';
import { getDisplayAspect } from '../lib/geometry';
import {
  EXPORT_MAX_EDGE,
  PREVIEW_MAX_EDGE,
  canvasToBlob,
  createInlineJpegPayload,
  decodeImageBitmap,
  exportImageBlob,
  sanitizeExportFileName,
  type ExportFormat,
  type ExportOutcome,
} from '../lib/imageUtils';
import { WebGLRenderer, renderEffectThumbnails, renderExportBlob } from '../engine/WebGLRenderer';
import { EFFECT_PRESETS } from '../presets/effects';
import { resolvePromptPreset } from '../lib/presetResolver';
import {
  createByokGeminiProvider,
  getStoredGeminiAnalyzePhoto,
  getStoredGeminiModel,
  setStoredGeminiAnalyzePhoto,
  setStoredGeminiModel,
} from '../lib/geminiProvider';
import { TopBar } from './TopBar';
import { PresetStrip } from './PresetStrip';
import {
  EffectsPanel,
  buildEffectComboPatch,
  getPrimaryEffectTool,
  type EffectToolId,
} from './EffectsPanel';
import { AdjustPanel, type AdjustToolId } from './AdjustPanel';
import { CropOverlay } from './CropOverlay';
import { RecipesPanel } from './RecipesPanel';
import { AiPromptPanel } from './AiPromptPanel';
import { ExportModal } from './ExportModal';

type EditorTab = 'filters' | 'effects' | 'adjust' | 'recipes' | 'ai';

interface EditorViewProps {
  photo: StudioPhoto;
  bundledPresets: PresetV1[];
  storedPresets: PresetV1[];
  geminiApiKey: string;
  loadPhotoBlob: (id: string) => Promise<Blob | undefined>;
  loadThumbnailBlob: (id: string) => Promise<Blob | undefined>;
  onPersistEditState: (id: string, editState: EditState) => Promise<void>;
  onBack: (updatedEditState: EditState) => void;
  onSavePreset: (preset: PresetV1) => Promise<void>;
  onDeletePreset: (id: string) => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<void>;
  onOpenSettings: () => void;
}

export function EditorView({
  photo,
  bundledPresets,
  storedPresets,
  geminiApiKey,
  loadPhotoBlob,
  loadThumbnailBlob,
  onPersistEditState,
  onBack,
  onSavePreset,
  onDeletePreset,
  onExportBackup,
  onImportBackup,
  onOpenSettings,
}: EditorViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const sessionRef = useRef<EditSession | null>(null);

  const allPresets = useMemo(
    () => [...bundledPresets, ...storedPresets],
    [bundledPresets, storedPresets]
  );
  const filterPresets = useMemo(
    () => bundledPresets.filter((p) => p.category !== 'glitch'),
    [bundledPresets]
  );

  // Create one edit session per photo.id
  if (!sessionRef.current) {
    sessionRef.current = createEditSession({
      photoId: photo.id,
      initialEditState: photo.editState,
      presets: allPresets,
      persist: onPersistEditState,
    });
  }

  const [snapshot, setSnapshot] = useState<EditSessionSnapshot>(() =>
    sessionRef.current!.getSnapshot()
  );
  const [tab, setTab] = useState<EditorTab>('filters');
  const [effectTool, setEffectTool] = useState<EffectToolId>('glitch');
  const [activeEffectComboId, setActiveEffectComboId] = useState<string | null>(null);
  const [adjustTool, setAdjustTool] = useState<AdjustToolId>('exposure');
  const [bypass, setBypass] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [filterThumbnails, setFilterThumbnails] = useState<Record<string, string>>({});
  const filterThumbsGeneratedForRef = useRef<string | null>(null);
  const [effectThumbnails, setEffectThumbnails] = useState<Record<string, string>>({});
  const effectThumbsGeneratedForRef = useRef<string | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [aiModel, setAiModel] = useState<string>(() => getStoredGeminiModel());
  const [analyzePhoto, setAnalyzePhoto] = useState<boolean>(() => getStoredGeminiAnalyzePhoto());
  const [aiStatus, setAiStatus] = useState<{
    tier?: 'bundled' | 'cache' | 'ai';
    message: string;
    isError?: boolean;
  } | null>(null);

  useEffect(() => {
    const session = sessionRef.current!;
    const unsubscribe = session.subscribe(() => {
      setSnapshot(session.getSnapshot());
    });
    return () => {
      unsubscribe();
      session.dispose();
    };
  }, []);

  useEffect(() => {
    sessionRef.current?.setPresets(allPresets);
  }, [allPresets]);

  const session = sessionRef.current;
  const { editState, activePreset, effectiveParams, canUndo, canRedo } = snapshot;

  // Initialize WebGL2 renderer and upload capped 2048px working texture once per photo
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let renderer: WebGLRenderer | null = null;
    let thumbUrl: string | null = null;

    setImageReady(false);
    setImageError(null);

    void (async () => {
      try {
        renderer = new WebGLRenderer(canvas);
        rendererRef.current = renderer;

        const [sourceBlob, thumbBlob] = await Promise.all([
          loadPhotoBlob(photo.id),
          loadThumbnailBlob(photo.id),
        ]);
        if (cancelled) {
          renderer.dispose();
          return;
        }
        if (thumbBlob) {
          thumbUrl = URL.createObjectURL(thumbBlob);
          setThumbnailUrl(thumbUrl);
        }
        if (!sourceBlob) {
          setImageError('Original photo blob missing from local storage.');
          return;
        }

        const bitmap = await decodeImageBitmap(sourceBlob, PREVIEW_MAX_EDGE);
        if (cancelled) {
          bitmap.close();
          renderer.dispose();
          return;
        }
        renderer.setSourceImage(bitmap, true); // closes bitmap immediately
        setImageReady(true);
      } catch (err) {
        if (!cancelled) {
          setImageError(err instanceof Error ? err.message : 'Failed to initialize WebGL2 editor.');
        }
      }
    })();

    return () => {
      cancelled = true;
      rendererRef.current = null;
      if (renderer) renderer.dispose();
      if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    };
  }, [photo.id, loadPhotoBlob, loadThumbnailBlob]);

  // Lazily generate real WebGL2 preview thumbnails once per photo for the active strip tab
  useEffect(() => {
    const isFiltersTab = tab === 'filters';
    const isEffectsTab = tab === 'effects';
    if (!isFiltersTab && !isEffectsTab) return;

    const generatedForRef = isFiltersTab ? filterThumbsGeneratedForRef : effectThumbsGeneratedForRef;
    if (generatedForRef.current === photo.id) return;
    generatedForRef.current = photo.id;

    const items = isFiltersTab
      ? filterPresets.map((p) => ({
          id: p.id,
          params: { ...p.params, preset_strength: 0.7 },
        }))
      : EFFECT_PRESETS.map((p) => ({ id: p.id, params: p.params }));
    const applyPreviews = isFiltersTab ? setFilterThumbnails : setEffectThumbnails;

    let cancelled = false;

    void (async () => {
      try {
        const blob = (await loadThumbnailBlob(photo.id)) ?? (await loadPhotoBlob(photo.id));
        if (!blob || cancelled) return;
        const bitmap = await decodeImageBitmap(blob, 160);
        if (cancelled) {
          bitmap.close();
          return;
        }
        const previews = await renderEffectThumbnails(bitmap, items, 140);
        if (!cancelled) {
          applyPreviews(previews);
        }
      } catch {
        // Silently fall back to CSS filter / base thumbnail if offscreen WebGL fails
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tab, photo.id, filterPresets, loadThumbnailBlob, loadPhotoBlob]);

  const showCropOverlay = tab === 'adjust' && adjustTool === 'crop' && imageReady;

  // Render whenever effective params, geometry, border, bypass, or crop overlay mode changes
  useEffect(() => {
    if (!imageReady || !rendererRef.current) return;
    const renderer = rendererRef.current;
    let cancelled = false;

    void (async () => {
      if (effectiveParams.lut_id !== 'none') {
        await renderer.ensureLut(effectiveParams.lut_id);
      }
      if (cancelled) return;
      renderer.render({
        params: effectiveParams,
        geometry: showCropOverlay
          ? { ...editState.geometry, cropRect: { x: 0, y: 0, w: 1, h: 1 } }
          : editState.geometry,
        border: showCropOverlay ? { width: 0, color: '#000000' } : editState.border,
        bypass,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [imageReady, effectiveParams, editState.geometry, editState.border, bypass, showCropOverlay]);

  const handleBack = () => {
    void session.flush();
    onBack(session.getSnapshot().editState);
  };

  const handleSaveRecipe = async (name: string) => {
    const recipe = session.buildRecipe(name);
    await onSavePreset(recipe);
  };

  const handlePromptSubmit = async (prompt: string) => {
    setAiStatus(null);
    try {
      const provider = geminiApiKey ? createByokGeminiProvider(geminiApiKey, fetch, aiModel) : null;
      let imagePayload: { mimeType: string; base64Data: string } | undefined;
      if (provider && analyzePhoto) {
        const sourceBlob = (await loadThumbnailBlob(photo.id)) ?? (await loadPhotoBlob(photo.id));
        if (sourceBlob) {
          imagePayload = await createInlineJpegPayload(sourceBlob);
        }
      }
      const result = await resolvePromptPreset({
        prompt,
        bundledPresets,
        cachedPresets: storedPresets,
        provider,
        image: imagePayload,
        onCachePreset: onSavePreset,
      });

      if (result.status === 'needs_key') {
        setAiStatus({ message: result.message, isError: false });
        return;
      }

      session.selectPreset(result.preset);
      setAiStatus({
        tier: result.tier,
        message: `Applied "${result.preset.name}"`,
      });
    } catch (err) {
      setAiStatus({
        message: err instanceof Error ? err.message : 'Prompt compilation failed.',
        isError: true,
      });
    }
  };

  const handleExport = async (
    format: ExportFormat,
    quality: number,
    fileName: string
  ): Promise<ExportOutcome> => {
    const sourceBlob = await loadPhotoBlob(photo.id);
    if (!sourceBlob) throw new Error('Original photo not found in storage.');

    const maxTex = Math.min(rendererRef.current?.maxTextureSize || EXPORT_MAX_EDGE, EXPORT_MAX_EDGE);
    const bitmap = await decodeImageBitmap(sourceBlob, maxTex);
    const blob = await renderExportBlob(
      bitmap,
      {
        params: effectiveParams,
        geometry: editState.geometry,
        border: editState.border,
      },
      (canvas) => canvasToBlob(canvas, format, quality)
    );
    const finalName = sanitizeExportFileName(fileName, format);
    return exportImageBlob(blob, finalName, format);
  };

  const tabs: Array<{ id: EditorTab; label: string; icon: typeof Layers }> = [
    { id: 'filters', label: 'Filters', icon: Layers },
    { id: 'effects', label: 'Effects', icon: Wand2 },
    { id: 'adjust', label: 'Adjust', icon: SlidersHorizontal },
    { id: 'recipes', label: 'Recipes', icon: Bookmark },
    { id: 'ai', label: 'AI', icon: Sparkles },
  ];

  const imageAspect = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1;
  const displayAspect = getDisplayAspect(imageAspect, editState.geometry.rotation);

  return (
    <div className="mx-auto flex h-full w-full max-w-5xl flex-col bg-black text-neutral-100">
      <TopBar
        canUndo={canUndo}
        canRedo={canRedo}
        onBack={handleBack}
        onUndo={() => session.undo()}
        onRedo={() => session.redo()}
        onReset={() => session.reset()}
        onSettings={onOpenSettings}
        onExport={() => setShowExport(true)}
      />

      {/* Photo canvas with press-and-hold Before/After (or interactive crop overlay) */}
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black p-2 select-none"
        onPointerDown={() => {
          if (!showCropOverlay) setBypass(true);
        }}
        onPointerUp={() => setBypass(false)}
        onPointerLeave={() => setBypass(false)}
        onPointerCancel={() => setBypass(false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {imageError ? (
          <div className="max-w-xs rounded-lg border border-red-900/50 bg-red-950/20 p-4 text-center text-xs text-red-300">
            {imageError}
          </div>
        ) : (
          <div className="relative flex max-h-full max-w-full items-center justify-center">
            <canvas
              ref={canvasRef}
              className="block max-h-full max-w-full object-contain shadow-2xl"
              style={{ maxHeight: 'calc(100dvh - 14rem)' }}
            />
            {showCropOverlay && (
              <CropOverlay
                cropRect={editState.geometry.cropRect}
                aspectRatio={editState.geometry.aspectRatio}
                displayAspect={displayAspect}
                onChange={(cropRect) => session.setGeometryPreview({ cropRect })}
                onCommit={() => session.commit()}
              />
            )}
          </div>
        )}

        {bypass && imageReady && !showCropOverlay && (
          <div className="pointer-events-none absolute left-3 top-3 rounded bg-black/75 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-neutral-200">
            Original
          </div>
        )}
      </div>

      {/* Bottom tray + labeled tab bar */}
      <section className="shrink-0 border-t border-neutral-900 bg-[#0a0a0a]">
        {tab === 'filters' && (
          <PresetStrip
            presets={filterPresets}
            activePresetId={editState.activePresetId}
            filterThumbnails={filterThumbnails}
            strength={editState.preset_strength}
            thumbnailUrl={thumbnailUrl}
            onSelectPreset={(preset) => session.selectPreset(preset)}
            onStrengthChange={(v) => session.setPresetStrength(v)}
            onStrengthCommit={() => session.commit()}
          />
        )}
        {tab === 'effects' && (
          <EffectsPanel
            effectPresets={EFFECT_PRESETS}
            activeEffectComboId={activeEffectComboId}
            effectThumbnails={effectThumbnails}
            editState={editState}
            activePreset={activePreset}
            effectiveParams={effectiveParams}
            thumbnailUrl={thumbnailUrl}
            activeTool={effectTool}
            onActiveToolChange={setEffectTool}
            onManualChange={(key, value) => {
              setActiveEffectComboId(null);
              session.setManual(key, value);
            }}
            onApplyEffectCombo={(preset) => {
              setActiveEffectComboId(preset ? preset.id : null);
              session.setManualBatch(
                buildEffectComboPatch(preset, activePreset, editState.preset_strength)
              );
              if (preset) {
                setEffectTool(getPrimaryEffectTool(preset.params));
              }
            }}
            onCommit={() => session.commit()}
          />
        )}
        {tab === 'adjust' && (
          <AdjustPanel
            editState={editState}
            imageAspect={imageAspect}
            activeTool={adjustTool}
            onActiveToolChange={setAdjustTool}
            onManualChange={(key, value) => session.setManual(key, value)}
            onHslChange={(channel, index, value) => session.setHsl(channel, index, value)}
            onGeometryPreview={(patch) => session.setGeometryPreview(patch)}
            onGeometryDiscrete={(patch) => session.setGeometryDiscrete(patch)}
            onBorderPreview={(patch) => session.setBorderPreview(patch)}
            onCommit={() => session.commit()}
          />
        )}
        {tab === 'recipes' && (
          <RecipesPanel
            recipes={storedPresets}
            activePresetId={editState.activePresetId}
            onSaveCurrentAsRecipe={(name) => void handleSaveRecipe(name)}
            onApplyRecipe={(recipe) => session.applyRecipe(recipe)}
            onDeleteRecipe={(id) => void onDeletePreset(id)}
            onExportBackup={onExportBackup}
            onImportBackup={(file) => void onImportBackup(file)}
          />
        )}
        {tab === 'ai' && (
          <AiPromptPanel
            hasApiKey={Boolean(geminiApiKey)}
            selectedModel={aiModel}
            onModelChange={(model) => {
              setAiModel(model);
              setStoredGeminiModel(model);
            }}
            analyzePhoto={analyzePhoto}
            onAnalyzePhotoChange={(enabled) => {
              setAnalyzePhoto(enabled);
              setStoredGeminiAnalyzePhoto(enabled);
            }}
            onSubmitPrompt={handlePromptSubmit}
            lastStatus={aiStatus}
            onOpenSettings={onOpenSettings}
          />
        )}

        <nav className="safe-bottom shrink-0 border-t border-neutral-900 bg-[#0a0a0a]">
          <div className="flex h-14 items-center justify-around">
            {tabs.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex flex-1 flex-col items-center justify-center gap-1 py-1.5 ${
                    active ? 'text-neutral-100' : 'text-neutral-500 active:text-neutral-300'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="text-[10px] font-medium tracking-wide">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </section>

      {showExport && (
        <ExportModal
          photoName={photo.name}
          onExport={handleExport}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
}
