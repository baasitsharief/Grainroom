import { isTauriRuntime } from './secretStore';

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PREVIEW_MAX_EDGE = 2048;
export const EXPORT_MAX_EDGE = 4096;
export const THUMBNAIL_MAX_EDGE = 400;
export const AI_ANALYSIS_MAX_EDGE = 512;

/**
 * Promisified wrapper around HTMLCanvasElement.toBlob.
 */
export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: 'image/jpeg' | 'image/png',
  quality?: number
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode canvas blob'));
      },
      type,
      type === 'image/jpeg' ? quality : undefined
    );
  });
}

export function isSupportedImageFile(file: File): boolean {
  if ((ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return true;
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

/**
 * Decode a Blob respecting EXIF orientation, optionally downscaling so the long edge
 * does not exceed maxEdge (keeping mobile VRAM/RAM low).
 */
export async function decodeImageBitmap(blob: Blob, maxEdge?: number): Promise<ImageBitmap> {
  let full: ImageBitmap;
  try {
    full = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch (err) {
    // Android WebView can throw DOMException when decoding content://-backed File handles
    // or with imageOrientation options; retry from an in-memory Blob snapshot.
    const buffered =
      typeof blob.arrayBuffer === 'function'
        ? new Blob([await blob.arrayBuffer()], { type: blob.type || 'image/jpeg' })
        : blob;
    try {
      full = await createImageBitmap(buffered, { imageOrientation: 'from-image' });
    } catch {
      try {
        full = await createImageBitmap(buffered);
      } catch {
        throw err;
      }
    }
  }
  if (!maxEdge || (full.width <= maxEdge && full.height <= maxEdge)) {
    return full;
  }
  const scale = maxEdge / Math.max(full.width, full.height);
  const targetW = Math.max(1, Math.round(full.width * scale));
  const targetH = Math.max(1, Math.round(full.height * scale));
  const resized = await createImageBitmap(full, {
    resizeWidth: targetW,
    resizeHeight: targetH,
    resizeQuality: 'high',
  });
  full.close();
  return resized;
}

/**
 * Generates a small (~400px) compressed JPEG thumbnail Blob from an ImageBitmap.
 */
export async function createThumbnailBlob(source: ImageBitmap, maxEdge = THUMBNAIL_MAX_EDGE): Promise<Blob> {
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to acquire 2D canvas context for thumbnail generation');
  ctx.drawImage(source, 0, 0, w, h);

  return canvasToBlob(canvas, 'image/jpeg', 0.82);
}

/**
 * Resizes a photo Blob to a small JPEG (default 512px max edge) and returns raw base64
 * suitable for Gemini REST `inlineData`.
 */
export async function createInlineJpegPayload(
  sourceBlob: Blob,
  maxEdge = AI_ANALYSIS_MAX_EDGE
): Promise<{ mimeType: 'image/jpeg'; base64Data: string }> {
  const bitmap = await decodeImageBitmap(sourceBlob, maxEdge);
  try {
    const thumbBlob = await createThumbnailBlob(bitmap, maxEdge);
    const buffer = await thumbBlob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return {
      mimeType: 'image/jpeg',
      base64Data: btoa(binary),
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Trigger a browser file download for a Blob.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Share exported image via Web Share API on mobile when supported, else download it.
 */
export async function shareOrDownloadBlob(
  blob: Blob,
  filename: string
): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], filename, { type: blob.type });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] }) &&
    typeof navigator.share === 'function'
  ) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (err) {
      // User cancelled share sheet or browser rejected; don't double-download on AbortError
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  downloadBlob(blob, filename);
  return 'downloaded';
}

export type ExportFormat = 'image/jpeg' | 'image/png';
export type ExportOutcome = 'saved' | 'shared' | 'downloaded' | 'cancelled';

/**
 * Default editable filename stem for an exported photo (without extension).
 */
export function defaultExportBaseName(photoName: string): string {
  const stem = photoName.replace(/\.[^.]+$/, '').trim();
  return stem ? `${stem}-edited` : 'grainroom-edit';
}

/**
 * Sanitizes a user-entered export name and ensures the canonical extension matches the chosen format.
 */
export function sanitizeExportFileName(
  rawName: string,
  format: ExportFormat,
  fallback = 'grainroom-edit'
): string {
  const ext = format === 'image/png' ? 'png' : 'jpg';
  const stripped = rawName
    .trim()
    .replace(/\.(jpe?g|png|webp)$/i, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim();
  const base = stripped || fallback.replace(/\.(jpe?g|png|webp)$/i, '').trim() || 'grainroom-edit';
  return `${base}.${ext}`;
}

/**
 * Exports an image Blob using the native OS Save As picker in Tauri (Desktop & Android SAF)
 * so the user can choose both folder and filename, falling back to Web Share / download on web.
 */
export async function exportImageBlob(
  blob: Blob,
  filename: string,
  format: ExportFormat
): Promise<ExportOutcome> {
  if (isTauriRuntime()) {
    const [{ save }, { writeFile }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-fs'),
    ]);
    const filterName = format === 'image/png' ? 'PNG Image' : 'JPEG Image';
    const targetPath = await save({
      defaultPath: filename,
      filters: [{ name: filterName, extensions: format === 'image/png' ? ['png'] : ['jpg', 'jpeg'] }],
    });
    if (!targetPath) {
      return 'cancelled';
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await writeFile(targetPath, bytes);
    return 'saved';
  }

  return shareOrDownloadBlob(blob, filename);
}
