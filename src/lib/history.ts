import { cloneEditState, createDefaultEditState, type EditState } from '../types/studio';

export const MAX_HISTORY = 50;

export interface HistoryState {
  past: EditState[];
  present: EditState;
  future: EditState[];
  /** Snapshot captured at the beginning of a continuous slider drag */
  pendingBase: EditState | null;
}

export function createHistory(initial: EditState): HistoryState {
  return {
    past: [],
    present: cloneEditState(initial),
    future: [],
    pendingBase: null,
  };
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((val, i) => deepEqual(val, b[i]));
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => k in objB && deepEqual(objA[k], objB[k]));
}

function statesEqual(a: EditState, b: EditState): boolean {
  return deepEqual(a, b);
}

/**
 * Push a discrete edit immediately (preset tap, rotate, flip, crop commit).
 */
export function pushHistory(history: HistoryState, next: EditState): HistoryState {
  const clonedNext = cloneEditState(next);
  if (statesEqual(history.present, clonedNext)) {
    return history;
  }
  const past = [...history.past, cloneEditState(history.present)].slice(-MAX_HISTORY);
  return {
    past,
    present: clonedNext,
    future: [],
    pendingBase: null,
  };
}

/**
 * Update present state during a continuous drag without pushing to undo history yet.
 */
export function previewHistory(history: HistoryState, next: EditState): HistoryState {
  return {
    ...history,
    present: cloneEditState(next),
    pendingBase: history.pendingBase ?? cloneEditState(history.present),
  };
}

/**
 * Commit a continuous drag as a single undo step on pointer release.
 */
export function commitPreview(history: HistoryState): HistoryState {
  if (!history.pendingBase) return history;
  if (statesEqual(history.pendingBase, history.present)) {
    return { ...history, pendingBase: null };
  }
  const past = [...history.past, cloneEditState(history.pendingBase)].slice(-MAX_HISTORY);
  return {
    past,
    present: cloneEditState(history.present),
    future: [],
    pendingBase: null,
  };
}

export function undoHistory(history: HistoryState): HistoryState {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  const past = history.past.slice(0, -1);
  return {
    past,
    present: cloneEditState(previous),
    future: [cloneEditState(history.present), ...history.future].slice(0, MAX_HISTORY),
    pendingBase: null,
  };
}

export function redoHistory(history: HistoryState): HistoryState {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  const future = history.future.slice(1);
  return {
    past: [...history.past, cloneEditState(history.present)].slice(-MAX_HISTORY),
    present: cloneEditState(next),
    future,
    pendingBase: null,
  };
}

/**
 * Resets all edits (color + geometry + border) as a single undoable step.
 */
export function resetHistory(history: HistoryState): HistoryState {
  return pushHistory(history, createDefaultEditState());
}
