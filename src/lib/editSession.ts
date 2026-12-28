import type { HslChannel, NumericParamKey, PresetParamsV1, PresetV1 } from '../types/preset';
import type { BorderState, EditState, GeometryState } from '../types/studio';
import { computeEffectiveParams, flattenToRecipe } from './editMath';
import {
  commitPreview,
  createHistory,
  previewHistory,
  pushHistory,
  redoHistory,
  resetHistory,
  undoHistory,
  type HistoryState,
} from './history';

export const DEFAULT_PRESET_STRENGTH = 0.7;

export interface EditSessionSnapshot {
  editState: EditState;
  activePreset: PresetV1 | null;
  effectiveParams: PresetParamsV1;
  canUndo: boolean;
  canRedo: boolean;
}

export interface EditSessionOptions {
  photoId: string;
  initialEditState: EditState;
  presets: PresetV1[];
  persist: (photoId: string, editState: EditState) => Promise<void> | void;
  debounceMs?: number;
}

export interface EditSession {
  getSnapshot(): EditSessionSnapshot;
  subscribe(listener: () => void): () => void;
  setPresets(presets: PresetV1[]): void;
  selectPreset(preset: PresetV1 | null): void;
  applyRecipe(recipe: PresetV1): void;
  setPresetStrength(strength: number): void;
  setManual(key: Exclude<NumericParamKey, 'preset_strength'>, value: number): void;
  setManualBatch(
    patch: Partial<Record<Exclude<NumericParamKey, 'preset_strength'>, number>>
  ): void;
  setHsl(channel: HslChannel, index: 0 | 1 | 2, value: number): void;
  setGeometryPreview(patch: Partial<GeometryState>): void;
  setGeometryDiscrete(patch: Partial<GeometryState>): void;
  setBorderPreview(patch: Partial<BorderState>): void;
  commit(): void;
  undo(): void;
  redo(): void;
  reset(): void;
  buildRecipe(name: string, tags?: string[]): PresetV1;
  flush(): Promise<void>;
  dispose(): void;
}

export function createEditSession(options: EditSessionOptions): EditSession {
  const { photoId, persist, debounceMs = 250 } = options;
  let presets = options.presets;
  let history: HistoryState = createHistory(options.initialEditState);
  let snapshot: EditSessionSnapshot = buildSnapshot();
  let dirty = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  function buildSnapshot(): EditSessionSnapshot {
    const editState = history.present;
    const activePreset = presets.find((p) => p.id === editState.activePresetId) ?? null;
    const effectiveParams = computeEffectiveParams(editState, activePreset);
    return {
      editState,
      activePreset,
      effectiveParams,
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
    };
  }

  function emit(): void {
    snapshot = buildSnapshot();
    for (const listener of listeners) {
      listener();
    }
  }

  function schedulePersist(): void {
    dirty = true;
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (dirty) {
        dirty = false;
        void persist(photoId, history.present);
      }
    }, debounceMs);
  }

  function updateHistory(next: HistoryState, shouldPersist = true): void {
    if (next === history) return;
    const stateChanged = next.present !== history.present;
    history = next;
    emit();
    if (shouldPersist && stateChanged) {
      schedulePersist();
    }
  }

  async function flush(): Promise<void> {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!dirty) return;
    dirty = false;
    await persist(photoId, history.present);
  }

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    setPresets(nextPresets) {
      presets = nextPresets;
      emit();
    },

    selectPreset(preset) {
      const current = history.present;
      const next: EditState = {
        ...current,
        activePresetId: preset ? preset.id : null,
        preset_strength: preset
          ? current.activePresetId === preset.id
            ? current.preset_strength
            : DEFAULT_PRESET_STRENGTH
          : 1,
      };
      updateHistory(pushHistory(history, next));
    },

    applyRecipe(recipe) {
      const current = history.present;
      const next: EditState = {
        ...current,
        activePresetId: recipe.id,
        preset_strength: DEFAULT_PRESET_STRENGTH,
        manualAdjustments: {},
      };
      updateHistory(pushHistory(history, next));
    },

    setPresetStrength(strength) {
      const next: EditState = {
        ...history.present,
        preset_strength: strength,
      };
      updateHistory(previewHistory(history, next));
    },

    setManual(key, value) {
      const current = history.present;
      const next: EditState = {
        ...current,
        manualAdjustments: {
          ...current.manualAdjustments,
          [key]: value,
        },
      };
      updateHistory(previewHistory(history, next));
    },

    setManualBatch(patch) {
      const current = history.present;
      const next: EditState = {
        ...current,
        manualAdjustments: {
          ...current.manualAdjustments,
          ...patch,
        },
      };
      updateHistory(pushHistory(history, next));
    },

    setHsl(channel, index, value) {
      const current = history.present;
      const prevTuple = current.manualAdjustments.hsl?.[channel] ?? [0, 0, 0];
      const nextTuple: [number, number, number] = [...prevTuple] as [number, number, number];
      nextTuple[index] = value;
      const next: EditState = {
        ...current,
        manualAdjustments: {
          ...current.manualAdjustments,
          hsl: {
            ...current.manualAdjustments.hsl,
            [channel]: nextTuple,
          },
        },
      };
      updateHistory(previewHistory(history, next));
    },

    setGeometryPreview(patch) {
      const current = history.present;
      const next: EditState = {
        ...current,
        geometry: { ...current.geometry, ...patch },
      };
      updateHistory(previewHistory(history, next));
    },

    setGeometryDiscrete(patch) {
      const current = history.present;
      const next: EditState = {
        ...current,
        geometry: { ...current.geometry, ...patch },
      };
      updateHistory(pushHistory(history, next));
    },

    setBorderPreview(patch) {
      const current = history.present;
      const next: EditState = {
        ...current,
        border: { ...current.border, ...patch },
      };
      updateHistory(previewHistory(history, next));
    },

    commit() {
      updateHistory(commitPreview(history), false);
    },

    undo() {
      updateHistory(undoHistory(history));
    },

    redo() {
      updateHistory(redoHistory(history));
    },

    reset() {
      updateHistory(resetHistory(history));
    },

    buildRecipe(name, tags) {
      return flattenToRecipe(history.present, snapshot.activePreset, name, tags);
    },

    flush,

    dispose() {
      void flush();
      listeners.clear();
    },
  };
}
