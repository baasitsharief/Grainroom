import { PRESET_SCHEMA_VERSION, sanitizePreset, type PresetV1 } from '../types/preset';
import { downloadBlob } from './imageUtils';

interface PresetBackupEnvelope {
  app: 'grainroom';
  version: typeof PRESET_SCHEMA_VERSION;
  exportedAt: string;
  presets: PresetV1[];
}

export function exportPresetsToJson(presets: PresetV1[]): void {
  const envelope: PresetBackupEnvelope = {
    app: 'grainroom',
    version: PRESET_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    presets: presets.filter((p) => p.source !== 'bundled'),
  };
  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `grainroom-recipes-${new Date().toISOString().slice(0, 10)}.json`);
}

const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function parsePresetsFromJsonFile(file: File): Promise<PresetV1[]> {
  if (file.size > MAX_BACKUP_FILE_BYTES) {
    throw new Error('Backup file is too large (max 5 MB).');
  }
  const text = await file.text();
  const parsed = JSON.parse(text) as unknown;

  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).presets)) {
    list = (parsed as Record<string, unknown>).presets as unknown[];
  } else {
    throw new Error('Invalid backup format: expected a preset array or Grainroom backup object.');
  }

  const valid: PresetV1[] = [];
  for (const item of list) {
    const clean = sanitizePreset(item, 'user_custom');
    if (clean && clean.source !== 'bundled') {
      valid.push(clean);
    }
  }
  return valid;
}
