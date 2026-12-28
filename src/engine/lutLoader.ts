import type { LutId } from '../types/preset';

/**
 * Loads 512x512 Hald CLUT PNGs from /luts/<lut_id>.png and caches GPU textures
 * per WebGL2 context. Explicitly disposes textures on cleanup.
 */
export class LutTextureCache {
  private gl: WebGL2RenderingContext;
  private textures = new Map<LutId, WebGLTexture>();
  private loading = new Map<LutId, Promise<WebGLTexture | null>>();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  getTexture(lutId: LutId): WebGLTexture | null {
    if (lutId === 'none') return null;
    return this.textures.get(lutId) ?? null;
  }

  async ensureLoaded(lutId: LutId): Promise<WebGLTexture | null> {
    if (lutId === 'none') return null;
    const cached = this.textures.get(lutId);
    if (cached) return cached;

    const inflight = this.loading.get(lutId);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const res = await fetch(`/luts/${lutId}.png`);
        if (!res.ok) return null;
        const blob = await res.blob();
        const bitmap = await createImageBitmap(blob, {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        });

        const gl = this.gl;
        const tex = gl.createTexture();
        if (!tex) {
          bitmap.close();
          return null;
        }
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
        bitmap.close();

        this.textures.set(lutId, tex);
        return tex;
      } catch {
        return null;
      } finally {
        this.loading.delete(lutId);
      }
    })();

    this.loading.set(lutId, promise);
    return promise;
  }

  dispose(): void {
    const gl = this.gl;
    for (const tex of this.textures.values()) {
      gl.deleteTexture(tex);
    }
    this.textures.clear();
    this.loading.clear();
  }
}
