import { HSL_CHANNELS, type LutId, type PresetParamsV1 } from '../types/preset';
import type { BorderState, GeometryState } from '../types/studio';
import { getRotatedDimensions } from '../lib/geometry';
import { LutTextureCache } from './lutLoader';
import { FRAGMENT_SHADER_SOURCE, VERTEX_SHADER_SOURCE } from './shaders';

export { getRotatedDimensions };

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'Unknown shader error';
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const program = gl.createProgram();
  if (!program) throw new Error('Failed to create WebGL program');
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? 'Unknown link error';
    gl.deleteProgram(program);
    throw new Error(`Program link error: ${log}`);
  }
  return program;
}

export interface RenderOptions {
  params: PresetParamsV1;
  geometry: GeometryState;
  border: BorderState;
  bypass?: boolean;
}

/**
 * Managed WebGL2 renderer designed for low mobile memory overhead.
 * Holds at most one active source image texture at a time and calls bitmap.close()
 * immediately after GPU upload.
 */
export class WebGLRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private imageTex: WebGLTexture | null = null;
  private lutCache: LutTextureCache;
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  private srcWidth = 1;
  private srcHeight = 1;
  private disposed = false;

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      throw new Error('WebGL2 is not supported on this device/browser.');
    }
    this.gl = gl;
    this.program = linkProgram(gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE);
    this.lutCache = new LutTextureCache(gl);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) throw new Error('Failed to create WebGL buffers');
    this.vao = vao;
    this.vbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const loc = gl.getAttribLocation(this.program, 'a_position');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  get maxTextureSize(): number {
    return this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number;
  }

  get sourceDimensions(): { width: number; height: number } {
    return { width: this.srcWidth, height: this.srcHeight };
  }

  private loc(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) {
      this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    }
    return this.uniforms.get(name) ?? null;
  }

  /**
   * Upload an ImageBitmap to the GPU and optionally close it immediately to free RAM.
   */
  setSourceImage(bitmap: ImageBitmap, closeAfterUpload = true): void {
    const gl = this.gl;
    if (this.imageTex) {
      gl.deleteTexture(this.imageTex);
      this.imageTex = null;
    }

    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to allocate WebGL texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);

    this.srcWidth = bitmap.width;
    this.srcHeight = bitmap.height;
    this.imageTex = tex;

    if (closeAfterUpload) {
      bitmap.close();
    }
  }

  async ensureLut(lutId: LutId): Promise<boolean> {
    if (lutId === 'none') return true;
    const tex = await this.lutCache.ensureLoaded(lutId);
    return tex !== null;
  }

  render(options: RenderOptions, targetWidth?: number, targetHeight?: number): void {
    if (this.disposed || !this.imageTex) return;
    const gl = this.gl;
    const { params, geometry, border, bypass = false } = options;

    const dims = getRotatedDimensions(this.srcWidth, this.srcHeight, geometry);
    const outW = Math.max(1, Math.round(targetWidth ?? dims.w));
    const outH = Math.max(1, Math.round(targetHeight ?? dims.h));

    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW;
      this.canvas.height = outH;
    }

    gl.viewport(0, 0, outW, outH);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    // Bind source image on unit 0
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
    gl.uniform1i(this.loc('u_image'), 0);

    // Bind Hald CLUT on unit 1
    const lutTex = this.lutCache.getTexture(params.lut_id);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, lutTex ?? this.imageTex);
    gl.uniform1i(this.loc('u_lut'), 1);
    gl.uniform1f(this.loc('u_hasLut'), lutTex ? 1.0 : 0.0);

    gl.uniform1f(this.loc('u_presetStrength'), params.preset_strength);
    gl.uniform1f(this.loc('u_bypass'), bypass ? 1.0 : 0.0);
    gl.uniform2f(this.loc('u_texSize'), this.srcWidth, this.srcHeight);
    gl.uniform2f(this.loc('u_outSize'), outW, outH);

    // Scalar uniforms
    gl.uniform1f(this.loc('u_exposure'), params.exposure);
    gl.uniform1f(this.loc('u_contrast'), params.contrast);
    gl.uniform1f(this.loc('u_highlights'), params.highlights);
    gl.uniform1f(this.loc('u_shadows'), params.shadows);
    gl.uniform1f(this.loc('u_temperature'), params.temperature);
    gl.uniform1f(this.loc('u_tint'), params.tint);
    gl.uniform1f(this.loc('u_saturation'), params.saturation);
    gl.uniform1f(this.loc('u_vibrance'), params.vibrance);
    gl.uniform1f(this.loc('u_sharpen'), params.sharpen);
    gl.uniform1f(this.loc('u_clarity'), params.clarity);
    gl.uniform1f(this.loc('u_dehaze'), params.dehaze);
    gl.uniform1f(this.loc('u_bloom'), params.bloom);
    gl.uniform1f(this.loc('u_halation'), params.halation);
    gl.uniform1f(this.loc('u_chromaticAberration'), params.chromatic_aberration);
    gl.uniform1f(this.loc('u_rgbSplit'), params.rgb_split);
    gl.uniform1f(this.loc('u_scanlines'), params.scanlines);
    gl.uniform1f(this.loc('u_glitch'), params.glitch);
    gl.uniform1f(this.loc('u_glitchSeed'), params.glitch_seed);
    gl.uniform1f(this.loc('u_pixelate'), params.pixelate);
    gl.uniform1f(this.loc('u_fade'), params.fade);
    gl.uniform1f(this.loc('u_grain'), params.grain);
    gl.uniform1f(this.loc('u_grainSize'), params.grain_size);
    gl.uniform1f(this.loc('u_vignette'), params.vignette);
    gl.uniform1f(this.loc('u_skinTone'), params.skin_tone);

    gl.uniform1f(this.loc('u_splitShadowHue'), params.split_tone_shadow_hue);
    gl.uniform1f(this.loc('u_splitShadowSat'), params.split_tone_shadow_sat);
    gl.uniform1f(this.loc('u_splitHighlightHue'), params.split_tone_highlight_hue);
    gl.uniform1f(this.loc('u_splitHighlightSat'), params.split_tone_highlight_sat);

    // 8-channel HSL array
    for (let i = 0; i < HSL_CHANNELS.length; i++) {
      const tuple = params.hsl[HSL_CHANNELS[i]];
      gl.uniform3f(this.loc(`u_hsl[${i}]`), tuple[0], tuple[1], tuple[2]);
    }

    // Geometry
    gl.uniform4f(
      this.loc('u_cropRect'),
      geometry.cropRect.x,
      geometry.cropRect.y,
      geometry.cropRect.w,
      geometry.cropRect.h
    );
    gl.uniform1f(this.loc('u_rotation'), geometry.rotation);
    gl.uniform2f(this.loc('u_flip'), geometry.flipX ? -1.0 : 1.0, geometry.flipY ? -1.0 : 1.0);
    gl.uniform1f(this.loc('u_straighten'), (geometry.straighten * Math.PI) / 180);
    gl.uniform2f(this.loc('u_perspective'), geometry.perspectiveX, geometry.perspectiveY);

    // Border
    const rgb = hexToRgbNormalized(border.color);
    gl.uniform1f(this.loc('u_borderWidth'), border.width);
    gl.uniform3f(this.loc('u_borderColor'), rgb[0], rgb[1], rgb[2]);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    if (this.imageTex) gl.deleteTexture(this.imageTex);
    this.lutCache.dispose();
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}

function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  }
  return [1, 1, 1];
}

/**
 * Ephemeral full-resolution export pipeline:
 * Creates a temporary offscreen WebGL2 renderer, uploads the pre-decoded bitmap,
 * renders once, encodes via the caller-provided callback, and disposes immediately.
 */
export async function renderExportBlob(
  bitmap: ImageBitmap,
  options: RenderOptions,
  encodeCanvas: (canvas: HTMLCanvasElement) => Promise<Blob>
): Promise<Blob> {
  const renderer = new WebGLRenderer();
  try {
    renderer.setSourceImage(bitmap, true);
    await renderer.ensureLut(options.params.lut_id);
    renderer.render(options);
    return await encodeCanvas(renderer.canvas);
  } finally {
    renderer.dispose();
  }
}

/**
 * Renders real WebGL2 preview data URLs for a list of param sets using a single
 * temporary offscreen renderer (one GPU upload, fast draw loop).
 * Loads any referenced Hald CLUT LUTs once each.
 */
export async function renderEffectThumbnails(
  bitmap: ImageBitmap,
  items: Array<{ id: string; params: PresetParamsV1 }>,
  maxEdge = 140
): Promise<Record<string, string>> {
  const renderer = new WebGLRenderer();
  const neutralGeometry: GeometryState = {
    cropRect: { x: 0, y: 0, w: 1, h: 1 },
    rotation: 0,
    flipX: false,
    flipY: false,
    straighten: 0,
    perspectiveX: 0,
    perspectiveY: 0,
    aspectRatio: 'original',
  };
  const noBorder: BorderState = { width: 0, color: '#000000' };
  const results: Record<string, string> = {};

  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height, 1));
    const tw = Math.max(32, Math.round(bitmap.width * scale));
    const th = Math.max(32, Math.round(bitmap.height * scale));
    renderer.setSourceImage(bitmap, true);

    const uniqueLuts = new Set<LutId>();
    for (const item of items) {
      if (item.params.lut_id !== 'none') uniqueLuts.add(item.params.lut_id);
    }
    await Promise.all(Array.from(uniqueLuts).map((lutId) => renderer.ensureLut(lutId)));

    for (const item of items) {
      renderer.render(
        {
          params: item.params,
          geometry: neutralGeometry,
          border: noBorder,
        },
        tw,
        th
      );
      results[item.id] = renderer.canvas.toDataURL('image/jpeg', 0.82);
    }
  } finally {
    renderer.dispose();
  }

  return results;
}
