# ValoLyrix Studio

A mobile-first, touch-friendly web studio for creating beat-synced vertical (`9:16`), square (`1:1`), and landscape (`16:9`) lyric videos directly in the browser with **IndexedDB** local persistence.

## Modes

- **Classic Timeline Editor** — Five-lane timeline (`Camera`, `Person`, `Text`, `Media`, `Audio` with waveform preview), word/line timing, person cutout extraction & refinement, text templates/fonts/effects/animations, transitions, and **Auto Lyric Zoom (`Vzoom`)** with `Off / Low / Medium / High` presets plus expandable fine-tuning.
- **Board Mode (3D Photo Camera Studio)** — Single-screen Three.js space where photos are imported at full original quality (up to your device's WebGL texture limit, zero default borders/filters/tilt; optional `Thin` or `Polaroid` frame) and laid out in depth. Move the camera (drag, pinch closer / farther, twist to tilt sideways, or WASD/QE on desktop), tap **Save camera spot** to store numbered spots with thumbnails, or use **Auto camera path** (`Fly to`, `Timing` including `Follow the beat`, `Closeness`, `Movement style`, `Speed`, photo picker, and `Keep | Try another | Undo` preview). Lyrics render as a fixed **2D screen-layer overlay** (`Pop | Fade | Slide up | Highlight | Typewriter`) with safe area margins, loaded hidden until revealed with **Show lyric here**, **Show all**, or dragged onto the Lyrics lane to type custom lines. Includes always-visible Undo/Redo with labeled history and a 4-step first-time guide.

Both modes share the same project data, song audio, and lyrics so you can switch modes at any time from the top-bar `...` menu.

## Architecture

- **State & Storage** (`src/store/useProjectStore.ts`, `src/engine/storage.ts`): Zustand store synced to IndexedDB with 60-step labeled Undo/Redo history and autosave status. Large binary assets (full-resolution photos, thumbnails, cutouts, audio) are stored as blobs by `assetKey` and hydrated on load/export—ephemeral `blob:` URLs are stripped before persisting.
- **3D Board Camera Model** (`src/engine/boardCamera3d.ts`): Right-handed Three.js world space (`+X` right, `+Y` up, `+Z` toward viewer). Camera pose `{x, y, z, roll, tilt, yaw}` uses `YXZ` Euler order with vertical FOV `50°`. Camera spots interpolate via centripetal Catmull-Rom spline with shortest-arc angle blending and hold first/last outside range. Includes Ramer-Douglas-Peucker path simplification, beat detection, `path / row / grid / spiral / scatter` zero-tilt layouts, and Auto camera path generation.
- **Pure HD 3D Renderer & 2D Lyrics Compositor** (`src/engine/boardRenderer3d.ts`, `src/engine/boardLyrics2d.ts`, `src/engine/boardExporter3d.ts`): Both the live Board preview and frame-by-frame exporter (`mediabunny` WebCodecs MP4 + AAC with MediaRecorder WebM fallback) share the exact same `Board3DRenderer.renderFrame()` (no tone mapping, trilinear mipmaps, max anisotropy, sRGB) and `drawBoard2DLyrics()` screen-space overlay driven by `playbackClock`.
- **Classic Mode Rendering & Export** (`src/engine/drawFrame.ts`, `src/engine/exporter.ts`): Canvas 2D renderer with Devanagari/Unicode font fallbacks, lyric text sanitization (`src/engine/lyricText.ts`), cutout layering (`behind` words → cutout → `front` words), WebM/MP4 export with Web Share API fallback.
- **Design System** (`src/styles/tokens.css`, `src/styles/black-theme.css`): Material 3 Expressive (`--m3-*` tonal tokens) supporting **Dark** (default), **AMOLED**, and **Light** modes with shape-morphing interactive states and spring easing.

## Local Scripts

```bash
npm run dev         # Start local Vite + Express dev server (port 3000)
npm run typecheck   # TypeScript type-check (tsc --noEmit)
npm run test:unit   # Run engine unit tests (node:test via tsx)
npm run build       # Production build
npm run test:e2e    # Run Playwright E2E suite
```
