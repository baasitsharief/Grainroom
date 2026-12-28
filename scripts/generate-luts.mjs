/**
 * Deterministic 512x512 Hald CLUT (level 8 -> 64x64x64 3D LUT) PNG generator.
 * Uses only Node.js built-ins (fs, path, zlib) — zero external dependencies.
 *
 * Output layout matches standard Hald CLUT level 8:
 *   size = 512, cube = 64 (8 * 8)
 *   For each pixel (x, y):
 *     index = y * 512 + x
 *     ri = index % 64
 *     gi = Math.floor(index / 64) % 64
 *     bi = Math.floor(index / (64 * 64))
 *     r = ri / 63, g = gi / 63, b = bi / 63
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../public/luts');
const LEVEL = 8;
const CUBE = LEVEL * LEVEL; // 64
const SIZE = LEVEL * LEVEL * LEVEL; // 512

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sCurve = (x, amount) => {
  const c = x * x * (3 - 2 * x);
  return lerp(x, c, amount);
};
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Film-inspired deterministic color transforms (input/output in [0, 1]).
 * Users can later drop their own 512x512 Hald CLUT PNGs into public/luts/ to swap any look.
 */
const LUT_TRANSFORMS = {
  // Warm golden skin tones, slightly lifted blacks, gentle pastel greens/blues
  portra_400_v2: (r, g, b) => {
    r = sCurve(r, 0.28);
    g = sCurve(g, 0.24);
    b = sCurve(b, 0.18);
    // Warm midtones & slight creamy highlight rolloff
    const y = luma(r, g, b);
    const mid = 4 * y * (1 - y);
    r = r * 1.03 + 0.025 * mid;
    g = g * 1.0 + 0.012 * mid;
    b = b * 0.94 - 0.015 * mid;
    // Slight shadow lift with cool-neutral base
    r = lerp(0.035, 0.985, r);
    g = lerp(0.032, 0.975, g);
    b = lerp(0.042, 0.955, b);
    // Gentle desaturation
    const ly = luma(r, g, b);
    r = lerp(ly, r, 0.92);
    g = lerp(ly, g, 0.92);
    b = lerp(ly, b, 0.9);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Tungsten-balanced cinematic look: teal/cyan shadows, amber highlights
  cinestill_800t: (r, g, b) => {
    r = sCurve(r, 0.42);
    g = sCurve(g, 0.36);
    b = sCurve(b, 0.32);
    const y = luma(r, g, b);
    const sh = Math.pow(1 - y, 1.6);
    const hi = Math.pow(y, 1.8);
    // Push shadows cool teal, highlights warm halation-ish amber
    r += -0.055 * sh + 0.065 * hi;
    g += 0.015 * sh + 0.012 * hi;
    b += 0.075 * sh - 0.05 * hi;
    // Rich contrast and slight black lift
    r = lerp(0.02, 1.0, r);
    g = lerp(0.028, 0.985, g);
    b = lerp(0.048, 0.97, b);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Punchy green/magenta consumer film vibes
  fuji_superia: (r, g, b) => {
    r = sCurve(r, 0.38);
    g = sCurve(g, 0.42);
    b = sCurve(b, 0.34);
    const y = luma(r, g, b);
    const sh = Math.pow(1 - y, 1.5);
    const hi = Math.pow(y, 1.6);
    // Cool emerald shadows, crisp highlights
    r += -0.03 * sh + 0.018 * hi;
    g += 0.045 * sh + 0.012 * hi;
    b += 0.018 * sh - 0.01 * hi;
    // Mild saturation boost
    const ly = luma(r, g, b);
    r = lerp(ly, r, 1.08);
    g = lerp(ly, g, 1.12);
    b = lerp(ly, b, 1.05);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Ilford HP5-inspired silver gelatin B&W with classic midtone bite
  hp5_bw: (r, g, b) => {
    // Classic film panchromatic weighting (slight red lift for pleasing skin)
    let y = 0.32 * r + 0.54 * g + 0.14 * b;
    y = sCurve(y, 0.48);
    // Subtle silver black lift & soft highlight shoulder
    y = lerp(0.045, 0.965, y);
    // Very faint warm-neutral paper tint
    return [clamp01(y * 1.01), clamp01(y), clamp01(y * 0.985)];
  },

  // Nostalgic warm Kodak Gold 200
  kodak_gold: (r, g, b) => {
    r = sCurve(r, 0.35);
    g = sCurve(g, 0.3);
    b = sCurve(b, 0.25);
    const y = luma(r, g, b);
    r = r * 1.07 + 0.02 * (1 - y);
    g = g * 1.01 + 0.01 * y;
    b = b * 0.87 - 0.01;
    const ly = luma(r, g, b);
    r = lerp(ly, r, 1.12);
    g = lerp(ly, g, 1.08);
    b = lerp(ly, b, 1.04);
    r = lerp(0.025, 0.99, r);
    g = lerp(0.02, 0.97, g);
    b = lerp(0.015, 0.91, b);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Low-contrast faded matte editorial look
  matte_fade: (r, g, b) => {
    r = sCurve(r, 0.12);
    g = sCurve(g, 0.12);
    b = sCurve(b, 0.12);
    r = lerp(0.09, 0.91, r);
    g = lerp(0.092, 0.905, g);
    b = lerp(0.105, 0.895, b);
    const ly = luma(r, g, b);
    r = lerp(ly, r, 0.82);
    g = lerp(ly, g, 0.82);
    b = lerp(ly, b, 0.84);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Fujifilm Classic Chrome inspired: muted documentary colors, deep cool shadows
  classic_chrome: (r, g, b) => {
    r = sCurve(r, 0.4);
    g = sCurve(g, 0.36);
    b = sCurve(b, 0.32);
    const y = luma(r, g, b);
    const sh = Math.pow(1 - y, 1.8);
    const hi = Math.pow(y, 1.7);
    r += -0.025 * sh + 0.015 * hi;
    g += -0.005 * sh + 0.005 * hi;
    b += 0.032 * sh - 0.018 * hi;
    const ly = luma(r, g, b);
    r = lerp(ly, r, 0.82);
    g = lerp(ly, g, 0.78);
    b = lerp(ly, b, 0.84);
    r = lerp(0.018, 0.97, r);
    g = lerp(0.02, 0.968, g);
    b = lerp(0.028, 0.955, b);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Fujifilm Classic Negative inspired: amber-green shadows, punchy warm highlights
  classic_neg: (r, g, b) => {
    r = sCurve(r, 0.5);
    g = sCurve(g, 0.46);
    b = sCurve(b, 0.4);
    const y = luma(r, g, b);
    const sh = Math.pow(1 - y, 1.6);
    const hi = Math.pow(y, 1.5);
    r += -0.02 * sh + 0.048 * hi;
    g += 0.028 * sh - 0.008 * hi;
    b += 0.01 * sh - 0.045 * hi;
    const ly = luma(r, g, b);
    r = lerp(ly, r, 1.12);
    g = lerp(ly, g, 0.95);
    b = lerp(ly, b, 0.92);
    r = lerp(0.025, 0.99, r);
    g = lerp(0.03, 0.975, g);
    b = lerp(0.028, 0.94, b);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Eterna cinema stock: soft low-contrast curve, gentle pastel teal shadows
  eterna: (r, g, b) => {
    r = sCurve(r, 0.14);
    g = sCurve(g, 0.14);
    b = sCurve(b, 0.14);
    const y = luma(r, g, b);
    const sh = Math.pow(1 - y, 1.5);
    r += -0.02 * sh;
    g += 0.012 * sh;
    b += 0.025 * sh;
    const ly = luma(r, g, b);
    r = lerp(ly, r, 0.78);
    g = lerp(ly, g, 0.8);
    b = lerp(ly, b, 0.82);
    r = lerp(0.055, 0.935, r);
    g = lerp(0.06, 0.935, g);
    b = lerp(0.072, 0.925, b);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Bleach bypass: skipped bleach bath, heavy metallic contrast & low saturation
  bleach_bypass: (r, g, b) => {
    const y = luma(r, g, b);
    const lumC = sCurve(y, 0.72);
    r = lerp(lumC, sCurve(r, 0.62), 0.42);
    g = lerp(lumC, sCurve(g, 0.62), 0.42);
    b = lerp(lumC, sCurve(b, 0.62), 0.45);
    r = lerp(0.01, 0.99, r * 0.98);
    g = lerp(0.012, 0.985, g * 0.99);
    b = lerp(0.02, 0.98, b * 1.01);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Kodachrome 64 slide film: deep rich contrast, ruby reds & warm amber tones
  kodachrome: (r, g, b) => {
    r = sCurve(r, 0.48);
    g = sCurve(g, 0.44);
    b = sCurve(b, 0.42);
    const y = luma(r, g, b);
    r = r * 1.06 + 0.01 * y;
    g = g * 0.99;
    b = b * 0.91 - 0.01 * (1 - y);
    const ly = luma(r, g, b);
    r = lerp(ly, r, 1.16);
    g = lerp(ly, g, 1.02);
    b = lerp(ly, b, 1.06);
    r = lerp(0.015, 0.995, r);
    g = lerp(0.015, 0.98, g);
    b = lerp(0.018, 0.945, b);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Velvia 50 slide film: vivid landscape saturation, crisp blacks & emerald/magenta pop
  velvia: (r, g, b) => {
    r = sCurve(r, 0.52);
    g = sCurve(g, 0.5);
    b = sCurve(b, 0.5);
    const ly = luma(r, g, b);
    r = lerp(ly, r, 1.24);
    g = lerp(ly, g, 1.28);
    b = lerp(ly, b, 1.26);
    r = lerp(0.01, 1.0, r);
    g = lerp(0.01, 1.0, g);
    b = lerp(0.012, 1.0, b);
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Cross-process (E6 in C41): yellow-green highlights, cyan-magenta shadows
  cross_process: (r, g, b) => {
    r = sCurve(r, 0.44);
    g = sCurve(g, 0.4);
    b = sCurve(b, 0.34);
    const y = luma(r, g, b);
    const sh = Math.pow(1 - y, 1.5);
    const hi = Math.pow(y, 1.4);
    r += 0.025 * sh + 0.025 * hi;
    g += -0.028 * sh + 0.055 * hi;
    b += 0.09 * sh - 0.08 * hi;
    return [clamp01(r), clamp01(g), clamp01(b)];
  },

  // Acros-inspired fine monochrome: silky smooth highlights, rich deep blacks
  acros_bw: (r, g, b) => {
    // Yellow-green weighted panchromatic curve for rich foliage & crisp skies
    let y = 0.28 * r + 0.62 * g + 0.1 * b;
    y = sCurve(y, 0.58);
    y = lerp(0.018, 0.985, y);
    // Very subtle cool-neutral silver tone
    return [clamp01(y * 0.985), clamp01(y * 0.995), clamp01(y * 1.015)];
  },
};

// Minimal CRC32 + PNG encoder using zlib
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgb(width, height, rgbData) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    rgbData.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const [id, transform] of Object.entries(LUT_TRANSFORMS)) {
  const rgb = Buffer.alloc(SIZE * SIZE * 3);
  // 8x8 grid of 64x64 tiles (matches shader sampleHaldClut exactly)
  for (let bi = 0; bi < CUBE; bi++) {
    const tileX = (bi % LEVEL) * CUBE;
    const tileY = Math.floor(bi / LEVEL) * CUBE;
    const b = bi / (CUBE - 1);
    for (let gi = 0; gi < CUBE; gi++) {
      const g = gi / (CUBE - 1);
      const y = tileY + gi;
      for (let ri = 0; ri < CUBE; ri++) {
        const r = ri / (CUBE - 1);
        const x = tileX + ri;
        const [ro, go, bo] = transform(r, g, b);
        const p = (y * SIZE + x) * 3;
        rgb[p] = Math.round(ro * 255);
        rgb[p + 1] = Math.round(go * 255);
        rgb[p + 2] = Math.round(bo * 255);
      }
    }
  }
  const png = encodePngRgb(SIZE, SIZE, rgb);
  const outPath = path.join(OUT_DIR, `${id}.png`);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${id}.png (${(png.length / 1024).toFixed(1)} KB)`);
}
