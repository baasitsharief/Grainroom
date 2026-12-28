# AI Colorist

Grainroom treats AI strictly as an **offline-first preset compiler** ("compile once, cache forever"), never as a runtime image renderer. Full-resolution photos are never uploaded; by default prompts are text-only, and users can opt in via the **Analyze photo** toggle to attach a resized **512px JPEG** (`inlineData`) so Gemini tailors the preset to the photo's actual lighting and colors.

## 3-Tier Preset Resolution

Implemented in [`src/lib/presetResolver.ts`](../src/lib/presetResolver.ts) via `resolvePromptPreset()`:

```mermaid
flowchart LR
  Prompt["User Vibe Prompt"] --> Img{"Analyze photo\ntoggle ON?"}
  Img -- Yes --> Key{"BYOK Gemini Key\nconfigured?"}
  Img -- No --> T1{"Tier 1: Bundled\n(score >= 0.60)"}
  T1 -- Hit --> Done1["Apply preset\n(0 AI calls)"]
  T1 -- Miss --> T2{"Tier 2: Local Cache\n& Recipes (score >= 0.55)"}
  T2 -- Hit --> Done2["Apply cached preset\n(0 AI calls)"]
  T2 -- Miss --> Key
  Key -- No --> Stub["Return needs_key\nmessage"]
  Key -- Yes --> T3["Tier 3: Gemini REST\nStructured Output (+ optional 512px JPEG)"]
  T3 --> Save["Sanitize, clamp,\nsave to local DB"]
  Save --> Done3["Apply preset\n(cached forever)"]
```

### Prompt Normalization & Scoring

`normalizePromptTokens(text)`:

- Lowercases, strips punctuation (keeping letters, digits, spaces, hyphens), drops tokens shorter than 2 characters, and removes common filler words (`a`, `make`, `photo`, `look`, `like`, `vibe`, `filter`, `preset`, `edit`, etc.).
- Deduplicates tokens into a unique list.

`scorePresetMatch(queryTokens, preset)` builds a haystack from `preset.name`, `preset.tags`, and `preset.id` (underscores replaced with spaces), then averages per-token scores:

- Exact token match in haystack: `+1.0`
- Substring match in `preset.name`: `+0.9`
- Partial substring match in any tag: `+0.5`

## BYOK Gemini Provider

Implemented in [`src/lib/geminiProvider.ts`](../src/lib/geminiProvider.ts) using direct `fetch` calls to the Gemini REST API (no SDK bundled).

### Supported Models & Fallback

```ts
export const GEMINI_MODELS = ['gemini-helium', 'gemini-4-hydrogen'] as const;
```

- The user's selected model is stored in `localStorage` under `grainroom_gemini_model`.
- The optional **Analyze photo** preference is stored in `localStorage` under `grainroom_gemini_analyze_photo` (defaults to `false`, text-only).
- `compilePrompt(prompt, image?)` calls `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with the API key sent in the `x-goog-api-key` header.
- When **Analyze photo** is enabled:
  - `EditorView` encodes a resized **512px max-edge JPEG** via `createInlineJpegPayload()` in [`src/lib/imageUtils.ts`](../src/lib/imageUtils.ts).
  - `resolvePromptPreset()` skips Tier 1 / Tier 2 keyword short-circuiting so Gemini actually analyzes the attached photo alongside the prompt.
  - The image is sent as `{ inlineData: { mimeType: 'image/jpeg', data: '<base64>' } }`, and the system instruction directs Gemini to consider exposure, highlights, shadows, white balance, color casts, and skin tones.
  - The returned preset is still sanitized, saved locally in `ai_cached` / **Recipes**, and remains 100% editable afterwards.
- If a model returns HTTP `404` (unavailable/deprecated for a key), it automatically falls back to the remaining model in `GEMINI_MODELS`. Other HTTP errors throw immediately with the parsed API error message.

### Structured Output Schema & Constraints

Requests pass `responseMimeType: 'application/json'` and `responseSchema: PRESET_RESPONSE_SCHEMA` built dynamically from `NUMERIC_PARAM_KEYS`, `HSL_CHANNELS`, and `LUT_IDS`:

- `temperature: 0.4`.
- System instruction explicitly forbids crop, rotation, straighten, perspective, or border fields.
- Bounds instruction is generated directly from `PARAM_BOUNDS`.
- `lut_id` is constrained to the `LUT_IDS` enum.
- After parsing, the response passes through `sanitizePreset(..., 'ai_cached')` with `version: 1` and `preset_strength: 1` before being persisted and applied.

### API Key Verification

`verifyGeminiApiKey(apiKey)` performs a lightweight `GET /v1beta/models` request (using the `x-goog-api-key` header) from [`SettingsModal`](../src/components/SettingsModal.tsx)'s **Test** button and reports whether the key is valid or surfaces the parsed error message (without echoing raw non-JSON upstream bodies).

## Key Storage (`SecretStore`)

Managed by [`src/lib/secretStore.ts`](../src/lib/secretStore.ts) under key name `grainroom_gemini_api_key`:

- **Browser / PWA:** `localStorage` by default, or `sessionStorage` when the user enables **Session only** in `SettingsModal`.
- **Tauri Desktop:** OS credential store via Rust `keyring` (`com.grainroom.editor` service).
- **Tauri Android:** Native Android Keystore AES-256-GCM encryption via `KeystoreHelper.kt` JNI bridge (`grainroom_secure_prefs`).

The editor functions fully offline without a key configured.
