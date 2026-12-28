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
  const full = await createImageBitmap(blob, { imageOrientation: 'from-image' });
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
