# ValoLyrix Studio

A mobile-first, touch-friendly web studio for creating beat-synced vertical (`9:16`), square (`1:1`), and landscape (`16:9`) lyric videos directly in the browser with **IndexedDB** local persistence.

## Modes

- **Classic Timeline Editor** — Five-lane timeline (`Camera`, `Person`, `Text`, `Media`, `Audio` with waveform preview), word/line timing, person cutout extraction & refinement, text templates/fonts/effects/animations, transitions, and **Auto Lyric Zoom (`Vzoom`)** with `Off / Low / Medium / High` presets plus expandable fine-tuning.
- **Board Mode (Semi-3D Canvas)** — Place multiple photos along a spacious S-curve path, arrange lyric words in front of or behind extracted person cutouts, keyframe a smooth moving camera across the canvas, and preview or bake directly into export.

Both modes share the same project data, song audio, and lyrics so you can switch modes at any time from the top-bar `...` menu.

## Architecture

- **State & Storage** (`src/store/useProjectStore.ts`, `src/engine/storage.ts`): Zustand store synced to IndexedDB. Large binary assets (photos, cutouts, audio) are stored as blobs by `assetKey` and hydrated on load/export—ephemeral `blob:` URLs are stripped before persisting.
- **Unified Camera Model** (`src/engine/boardCamera.ts`): Board camera poses use `{ x, y, zoom, rotation }` with legacy `scale` normalized transparently. Helper functions handle S-curve auto-spread (`computeSpreadPhotoPosition`), rotated word-to-world projection (`computeWordWorldPosition`), and frustum culling / out-of-frame detection (`isPointInBoardCamera`).
- **Rendering & Export** (`src/engine/drawFrame.ts`, `src/engine/exporter.ts`): Canvas 2D renderer with Devanagari/Unicode font fallbacks, lyric text sanitization (`src/engine/lyricText.ts`), cutout layering (`behind` words → cutout → `front` words), WebM/MP4 export with Web Share API fallback, and one-tap **Retry with Fast quality** recovery for memory-constrained mobile devices.
- **Design System** (`src/styles/tokens.css`, `src/styles/black-theme.css`): Material 3 Expressive (`--m3-*` tonal tokens) supporting **Dark** (default), **AMOLED**, and **Light** modes with shape-morphing interactive states and spring easing.

## Local Scripts

```bash
npm run dev         # Start local Vite + Express dev server (port 3000)
npm run typecheck   # TypeScript type-check (tsc --noEmit)
npm run test:unit   # Run engine unit tests (node:test via tsx)
npm run build       # Production build
npm run test:e2e    # Run Playwright E2E suite
```
