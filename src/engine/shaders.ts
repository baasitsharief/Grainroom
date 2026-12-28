export const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 a_position;
out vec2 v_uv;

void main() {
  // Flip Y so (0, 0) is top-left in UV space, matching DOM/ImageBitmap coordinates
  v_uv = vec2(a_position.x * 0.5 + 0.5, 0.5 - a_position.y * 0.5);
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler2D u_lut;
uniform float u_hasLut;
uniform float u_presetStrength;
uniform float u_bypass; // 1.0 shows unedited original (before/after)

// Image dimensions (for aspect-correct straighten, sharpen, clarity, grain)
uniform vec2 u_texSize;
uniform vec2 u_outSize;

// Color / tone uniforms
uniform float u_exposure;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_temperature;
uniform float u_tint;
uniform float u_saturation;
uniform float u_vibrance;
uniform float u_sharpen;
uniform float u_clarity;
uniform float u_dehaze;
uniform float u_bloom;
uniform float u_halation;
uniform float u_chromaticAberration;
uniform float u_rgbSplit;
uniform float u_scanlines;
uniform float u_glitch;
uniform float u_glitchSeed;
uniform float u_pixelate;
uniform float u_fade;
uniform float u_grain;
uniform float u_grainSize;
uniform float u_vignette;
uniform float u_skinTone;

// Split tone
uniform float u_splitShadowHue;
uniform float u_splitShadowSat;
uniform float u_splitHighlightHue;
uniform float u_splitHighlightSat;

// 8-channel HSL: [hue, sat, light] for red, orange, yellow, green, aqua, blue, purple, magenta
uniform vec3 u_hsl[8];

// Geometry (inverse transform from output UV to source image UV)
uniform vec4 u_cropRect;     // x, y, w, h in [0, 1]
uniform float u_rotation;    // degrees (0, 90, 180, 270)
uniform vec2 u_flip;         // x, y (1.0 normal, -1.0 flipped)
uniform float u_straighten;  // radians
uniform vec2 u_perspective;  // x, y in [-1, 1]

// Border
uniform float u_borderWidth; // normalized [0, 0.15]
uniform vec3 u_borderColor;

const float PI = 3.14159265359;

float getLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 rgb2hsl(vec3 c) {
  float cMax = max(c.r, max(c.g, c.b));
  float cMin = min(c.r, min(c.g, c.b));
  float delta = cMax - cMin;
  float h = 0.0;
  float s = 0.0;
  float l = (cMax + cMin) * 0.5;
  if (delta > 1e-5) {
    s = l < 0.5 ? delta / (cMax + cMin) : delta / (2.0 - cMax - cMin);
    if (cMax == c.r) {
      h = mod((c.g - c.b) / delta, 6.0);
    } else if (cMax == c.g) {
      h = (c.b - c.r) / delta + 2.0;
    } else {
      h = (c.r - c.g) / delta + 4.0;
    }
    h /= 6.0;
    if (h < 0.0) h += 1.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  float h = fract(hsl.x);
  float s = clamp(hsl.y, 0.0, 1.0);
  float l = clamp(hsl.z, 0.0, 1.0);
  if (s < 1e-5) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0)
  );
}

// Smooth circular hue weight centered at centerH (normalized [0..1])
float hueWeight(float h, float centerH, float halfWidth) {
  float d = abs(h - centerH);
  d = min(d, 1.0 - d);
  return smoothstep(halfWidth, 0.0, d);
}

// 512x512 Hald CLUT (level 8 -> 64x64x64) trilinear lookup
vec3 sampleHaldClut(vec3 color) {
  vec3 c = clamp(color, 0.0, 1.0);
  const float CUBE = 64.0;
  const float SIZE = 512.0;

  float bluePos = c.b * (CUBE - 1.0);
  float b0 = floor(bluePos);
  float b1 = min(CUBE - 1.0, b0 + 1.0);
  float bFrac = bluePos - b0;

  float r = c.r * (CUBE - 1.0);
  float g = c.g * (CUBE - 1.0);

  // Slice layout: 8 tiles across x 8 tiles down (each tile 64x64 pixels)
  float x0 = mod(b0, 8.0) * CUBE + r + 0.5;
  float y0 = floor(b0 / 8.0) * CUBE + g + 0.5;
  float x1 = mod(b1, 8.0) * CUBE + r + 0.5;
  float y1 = floor(b1 / 8.0) * CUBE + g + 0.5;

  // Since WebGL uploads with UNPACK_FLIP_Y_WEBGL = false, row 0 is at v=0
  vec3 c0 = texture(u_lut, vec2(x0, y0) / SIZE).rgb;
  vec3 c1 = texture(u_lut, vec2(x1, y1) / SIZE).rgb;
  return mix(c0, c1, bFrac);
}

// Inverse geometry transform: maps output UV [0..1] -> source image UV
vec2 mapUv(vec2 outUv) {
  // 1. Border framing inset
  float minDim = min(u_outSize.x, u_outSize.y);
  vec2 borderFrac = (u_borderWidth * minDim) / max(u_outSize, vec2(1.0));
  vec2 inside = (outUv - borderFrac) / max(vec2(1.0) - 2.0 * borderFrac, vec2(0.001));

  // If outside the border frame, return sentinel
  if (inside.x < 0.0 || inside.x > 1.0 || inside.y < 0.0 || inside.y > 1.0) {
    return vec2(-99.0);
  }

  // 2. Crop rect
  vec2 uv = u_cropRect.xy + inside * u_cropRect.zw;

  // 3. Perspective skew + Straighten around center (0.5, 0.5)
  vec2 p = uv - 0.5;
  // Simple projective trapezoid skew
  float denom = 1.0 + p.y * u_perspective.y * 0.45 + p.x * u_perspective.x * 0.45;
  p = p / max(denom, 0.25);

  float cs = cos(-u_straighten);
  float sn = sin(-u_straighten);
  float aspect = u_texSize.x / max(u_texSize.y, 1.0);
  vec2 pa = vec2(p.x * aspect, p.y);
  vec2 pr = vec2(pa.x * cs - pa.y * sn, pa.x * sn + pa.y * cs);
  p = vec2(pr.x / aspect, pr.y);
  uv = p + 0.5;

  // 4. Flip & 90-degree rotation
  vec2 rp = uv - 0.5;
  rp *= u_flip;
  float rotRad = radians(-u_rotation);
  float cr = cos(rotRad);
  float sr = sin(rotRad);
  rp = vec2(rp.x * cr - rp.y * sr, rp.x * sr + rp.y * cr);
  uv = rp + 0.5;

  return uv;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 imgUv = mapUv(v_uv);

  // Border region
  if (imgUv.x < -10.0) {
    outColor = vec4(u_borderColor, 1.0);
    return;
  }

  // Outside image after straighten/perspective -> dark matte
  if (imgUv.x < 0.0 || imgUv.x > 1.0 || imgUv.y < 0.0 || imgUv.y > 1.0) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec3 base = texture(u_image, imgUv).rgb;

  // Press-and-hold Before/After bypass
  if (u_bypass > 0.5) {
    outColor = vec4(base, 1.0);
    return;
  }

  // Optional Pixelate / Mosaic (aspect-correct blocks, deterministic across preview/export)
  vec2 workUv = imgUv;
  if (u_pixelate > 0.001) {
    float aspect = u_texSize.x / max(u_texSize.y, 1.0);
    float cellsY = mix(220.0, 28.0, clamp(u_pixelate, 0.0, 1.0));
    vec2 grid = vec2(max(8.0, floor(cellsY * aspect)), cellsY);
    workUv = (floor(workUv * grid) + 0.5) / grid;
  }

  // Optional deterministic Glitch Slice tearing (layout controlled by u_glitchSeed, intensity by u_glitch)
  float glitchRgbBoost = 0.0;
  if (u_glitch > 0.001) {
    float seed = u_glitchSeed * 97.31 + 1.13;
    float tearShift = 0.0;

    // Layer 1: medium VHS tracking bands
    float row1 = floor(workUv.y * 26.0 + hash21(vec2(floor(workUv.y * 7.0), seed)) * 0.65);
    float r1 = hash21(vec2(row1, seed));
    float thresh1 = mix(0.93, 0.48, u_glitch);
    if (r1 > thresh1) {
      float dir1 = hash21(vec2(row1 + 13.7, seed + 4.1)) * 2.0 - 1.0;
      tearShift += dir1 * u_glitch * 0.095;
      glitchRgbBoost = max(glitchRgbBoost, u_glitch * 0.012);
    }

    // Layer 2: thin sharp datamosh slices
    float row2 = floor(workUv.y * 74.0);
    float r2 = hash21(vec2(row2 + 5.3, seed + 19.7));
    float thresh2 = mix(0.96, 0.62, u_glitch);
    if (r2 > thresh2) {
      float dir2 = hash21(vec2(row2 + 31.1, seed + 8.3)) * 2.0 - 1.0;
      tearShift += dir2 * u_glitch * 0.14;
      glitchRgbBoost = max(glitchRgbBoost, u_glitch * 0.02);
    }

    // Mirror-clamp horizontal tear shift so bright borders don't wrap onto the opposite edge
    float shiftedX = workUv.x + tearShift;
    workUv.x = clamp(1.0 - abs(mod(shiftedX, 2.0) - 1.0), 0.0, 1.0);
  }

  if (u_pixelate > 0.001 || u_glitch > 0.001) {
    base = texture(u_image, clamp(workUv, 0.0, 1.0)).rgb;
  }

  // Optional radial Chromatic Aberration (subtle retro/CCD lens fringe)
  if (u_chromaticAberration > 0.001) {
    vec2 centerDelta = workUv - 0.5;
    float edgeDist = length(centerDelta);
    vec2 shift = centerDelta * (u_chromaticAberration * 0.0085 * (0.35 + edgeDist * 1.4));
    base.r = texture(u_image, clamp(workUv + shift, 0.0, 1.0)).r;
    base.b = texture(u_image, clamp(workUv - shift, 0.0, 1.0)).b;
  }

  // Optional horizontal RGB Split (VHS / anaglyph / cyber glitch) + torn-slice RGB fringe
  float totalSplit = u_rgbSplit * 0.024 + glitchRgbBoost;
  if (totalSplit > 0.0005) {
    vec2 splitOffset = vec2(totalSplit, 0.0);
    base.r = texture(u_image, clamp(workUv + splitOffset, 0.0, 1.0)).r;
    base.b = texture(u_image, clamp(workUv - splitOffset, 0.0, 1.0)).b;
  }

  vec3 color = base;

  // 1. Optional Hald CLUT 3D LUT lookup blended by preset strength
  if (u_hasLut > 0.5 && u_presetStrength > 0.001) {
    vec3 lutColor = sampleHaldClut(color);
    color = mix(color, lutColor, clamp(u_presetStrength, 0.0, 1.0));
  }

  // 2. Sharpen & Clarity (local spatial kernels)
  vec2 texel = 1.0 / max(u_texSize, vec2(1.0));
  if (u_sharpen > 0.001) {
    vec3 blur = (
      texture(u_image, clamp(workUv + vec2(texel.x, 0.0), 0.0, 1.0)).rgb +
      texture(u_image, clamp(workUv - vec2(texel.x, 0.0), 0.0, 1.0)).rgb +
      texture(u_image, clamp(workUv + vec2(0.0, texel.y), 0.0, 1.0)).rgb +
      texture(u_image, clamp(workUv - vec2(0.0, texel.y), 0.0, 1.0)).rgb
    ) * 0.25;
    color += (base - blur) * (u_sharpen * 1.1);
  }
  if (abs(u_clarity) > 0.001) {
    vec2 wide = texel * 4.5;
    vec3 blurWide = (
      texture(u_image, clamp(workUv + vec2(wide.x, wide.y), 0.0, 1.0)).rgb +
      texture(u_image, clamp(workUv + vec2(-wide.x, wide.y), 0.0, 1.0)).rgb +
      texture(u_image, clamp(workUv + vec2(wide.x, -wide.y), 0.0, 1.0)).rgb +
      texture(u_image, clamp(workUv + vec2(-wide.x, -wide.y), 0.0, 1.0)).rgb
    ) * 0.25;
    float lum = getLuma(color);
    float midMask = 4.0 * lum * (1.0 - lum);
    color += (base - blurWide) * (u_clarity * 0.55 * midMask);
  }

  // 3. Exposure (EV stops)
  color *= exp2(u_exposure * 0.85);

  // 4. White Balance (Temperature & Tint)
  color.r += u_temperature * 0.14;
  color.b -= u_temperature * 0.14;
  color.g -= u_tint * 0.10;
  color.r += u_tint * 0.04;
  color.b += u_tint * 0.04;

  color = max(color, 0.0);

  // 5. Highlights & Shadows (luminance-masked)
  float lum = getLuma(clamp(color, 0.0, 1.0));
  float shadowMask = pow(1.0 - lum, 2.0);
  float highlightMask = pow(lum, 2.0);
  color += u_shadows * 0.28 * shadowMask;
  color += u_highlights * 0.28 * highlightMask;

  // 6. Contrast (pivot around 0.5)
  color = clamp(color, 0.0, 1.0);
  float cFactor = 1.0 + u_contrast * 0.65;
  color = (color - 0.5) * cFactor + 0.5;
  color = clamp(color, 0.0, 1.0);

  // 7. Skin Tone & 8-channel HSL
  vec3 hsl = rgb2hsl(color);
  if (abs(u_skinTone) > 0.001) {
    float skinW = hueWeight(hsl.x, 0.075, 0.09) * smoothstep(0.08, 0.3, hsl.y);
    hsl.x = fract(hsl.x + u_skinTone * 0.035 * skinW);
    hsl.y = clamp(hsl.y + u_skinTone * 0.04 * skinW, 0.0, 1.0);
  }

  // Channel centers: red, orange, yellow, green, aqua, blue, purple, magenta
  const float centers[8] = float[8](0.0, 0.083, 0.167, 0.333, 0.5, 0.667, 0.778, 0.90);
  const float widths[8]  = float[8](0.075, 0.075, 0.085, 0.12, 0.10, 0.11, 0.09, 0.09);

  float dH = 0.0;
  float dS = 0.0;
  float dL = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 adj = u_hsl[i];
    if (abs(adj.x) > 0.0005 || abs(adj.y) > 0.0005 || abs(adj.z) > 0.0005) {
      float w = hueWeight(hsl.x, centers[i], widths[i]) * smoothstep(0.02, 0.15, hsl.y);
      dH += adj.x * w * 0.08;
      dS += adj.y * w * 0.65;
      dL += adj.z * w * 0.25;
    }
  }
  hsl.x = fract(hsl.x + dH);
  hsl.y = clamp(hsl.y + dS, 0.0, 1.0);
  hsl.z = clamp(hsl.z + dL, 0.0, 1.0);
  color = hsl2rgb(hsl);

  // 8. Global Saturation & Vibrance (skin-protecting muted boost)
  if (abs(u_vibrance) > 0.001) {
    float vMax = max(color.r, max(color.g, color.b));
    float vMin = min(color.r, min(color.g, color.b));
    float vSat = vMax - vMin;
    float vAmt = u_vibrance * 0.85 * (1.0 - smoothstep(0.15, 0.9, vSat));
    // Softly dampen vibrance on warm skin hues to keep portraits natural
    vec3 vHsl = rgb2hsl(color);
    float skinProtect = 1.0 - 0.55 * hueWeight(vHsl.x, 0.075, 0.09) * smoothstep(0.08, 0.35, vHsl.y);
    float vLum = getLuma(color);
    color = mix(vec3(vLum), color, max(0.0, 1.0 + vAmt * skinProtect));
    color = clamp(color, 0.0, 1.0);
  }
  float satLum = getLuma(color);
  color = mix(vec3(satLum), color, 1.0 + u_saturation);
  color = clamp(color, 0.0, 1.0);

  // 8b. Dehaze (positive cuts haze & deepens blacks/color; negative adds dreamy atmospheric mist)
  if (abs(u_dehaze) > 0.001) {
    if (u_dehaze > 0.0) {
      float dh = u_dehaze * 0.65;
      color = clamp((color - vec3(0.06 * dh)) / max(1.0 - 0.06 * dh, 0.5), 0.0, 1.0);
      color = clamp((color - 0.5) * (1.0 + dh * 0.35) + 0.5, 0.0, 1.0);
      float dhLum = getLuma(color);
      color = mix(vec3(dhLum), color, 1.0 + dh * 0.25);
    } else {
      float haze = -u_dehaze * 0.55;
      color = mix(color, vec3(0.92, 0.93, 0.95), haze * (0.28 + 0.22 * (1.0 - getLuma(color))));
      color = (color - 0.5) * (1.0 - haze * 0.28) + 0.5;
    }
    color = clamp(color, 0.0, 1.0);
  }

  // 8c. Bloom (soft highlight diffusion) & Halation (warm red-orange film highlight aura)
  if (u_bloom > 0.001 || u_halation > 0.001) {
    vec2 r1 = texel * 5.0;
    vec2 r2 = texel * 11.0;
    vec3 glowAcc = vec3(0.0);
    glowAcc += max(texture(u_image, clamp(workUv + vec2(r1.x, 0.0), 0.0, 1.0)).rgb - 0.58, 0.0);
    glowAcc += max(texture(u_image, clamp(workUv - vec2(r1.x, 0.0), 0.0, 1.0)).rgb - 0.58, 0.0);
    glowAcc += max(texture(u_image, clamp(workUv + vec2(0.0, r1.y), 0.0, 1.0)).rgb - 0.58, 0.0);
    glowAcc += max(texture(u_image, clamp(workUv - vec2(0.0, r1.y), 0.0, 1.0)).rgb - 0.58, 0.0);
    glowAcc += max(texture(u_image, clamp(workUv + vec2(r2.x, r2.y), 0.0, 1.0)).rgb - 0.62, 0.0) * 0.85;
    glowAcc += max(texture(u_image, clamp(workUv + vec2(-r2.x, r2.y), 0.0, 1.0)).rgb - 0.62, 0.0) * 0.85;
    glowAcc += max(texture(u_image, clamp(workUv + vec2(r2.x, -r2.y), 0.0, 1.0)).rgb - 0.62, 0.0) * 0.85;
    glowAcc += max(texture(u_image, clamp(workUv + vec2(-r2.x, -r2.y), 0.0, 1.0)).rgb - 0.62, 0.0) * 0.85;
    glowAcc *= 0.25;

    if (u_bloom > 0.001) {
      vec3 bGlow = glowAcc * (u_bloom * 0.72);
      // Screen blend for soft, non-clipping diffusion
      color = 1.0 - (1.0 - color) * (1.0 - clamp(bGlow, 0.0, 0.95));
    }
    if (u_halation > 0.001) {
      float hlLum = getLuma(glowAcc);
      vec3 haloTint = vec3(1.0, 0.34, 0.14);
      vec3 hGlow = haloTint * hlLum * (u_halation * 1.15);
      // Keep halation concentrated along bright edges rather than washing whole shadows
      color = 1.0 - (1.0 - color) * (1.0 - clamp(hGlow, 0.0, 0.92));
    }
    color = clamp(color, 0.0, 1.0);
  }

  // 9. Split Tone (shadow & highlight tint)
  if (u_splitShadowSat > 0.001 || u_splitHighlightSat > 0.001) {
    float l = getLuma(color);
    if (u_splitShadowSat > 0.001) {
      vec3 sTint = hsl2rgb(vec3(u_splitShadowHue, 0.75, 0.5));
      float sw = pow(1.0 - l, 1.6) * u_splitShadowSat * 0.45;
      color = mix(color, color + (sTint - 0.5) * 0.65, sw);
    }
    if (u_splitHighlightSat > 0.001) {
      vec3 hTint = hsl2rgb(vec3(u_splitHighlightHue, 0.75, 0.5));
      float hw = pow(l, 1.6) * u_splitHighlightSat * 0.45;
      color = mix(color, color + (hTint - 0.5) * 0.65, hw);
    }
    color = clamp(color, 0.0, 1.0);
  }

  // 10. Fade (lifted blacks)
  if (u_fade > 0.001) {
    float lift = u_fade * 0.14;
    color = mix(vec3(lift), color, 1.0 - u_fade * 0.14);
  }

  // 11. Vignette
  if (u_vignette > 0.001) {
    vec2 center = v_uv - 0.5;
    float dist = length(center * vec2(1.1, 1.1));
    float vig = smoothstep(0.32, 0.85, dist);
    color *= 1.0 - vig * u_vignette * 0.65;
  }

  // 12. Analog Film Grain (subtle, organic, weighted toward midtones)
  if (u_grain > 0.001) {
    float scale = mix(1.0, 2.8, u_grainSize);
    vec2 grainCoord = floor((v_uv * u_outSize) / scale);
    float n = hash21(grainCoord) - 0.5;
    float gLum = getLuma(color);
    float midWeight = 0.35 + 0.65 * (1.0 - abs(gLum * 2.0 - 1.0));
    color += n * u_grain * 0.11 * midWeight;
  }

  // 13. CRT / VHS Scanlines
  if (u_scanlines > 0.001) {
    float lineFreq = max(140.0, min(u_outSize.y * 0.45, 360.0));
    float scan = 0.5 + 0.5 * sin(v_uv.y * lineFreq * PI);
    float depth = mix(0.0, 0.46, u_scanlines);
    color *= 1.0 - scan * depth;
  }

  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
