# Changelog

## 1.0.0 — Complete Studio Rebuild

### Added
- **Foundation (Phase 1):** Migrated codebase to strict TypeScript, Tailwind CSS, and Zustand (`useProjectStore`) with gesture-batched Undo/Redo, IndexedDB autosave and binary caches (`idb`), master `<audio>` playback clock (`playbackClock`), and a single shared `drawFrame` renderer for live preview and export.
- **Flat-Black Studio UI (Phase 2):** Built design token system (`src/styles/tokens.css`), desktop 5-zone resizable layout, single-column mobile layout with center-playhead timeline and solid half-height bottom sheets, per-panel ErrorBoundaries, EmptyStates, and Escape/backdrop-closable modals.
- **Song & Lyrics Import (Phase 3):** Converted Vercel serverless routes (`api/lyrics.ts`, `api/lyrics/lrclib.ts`, `api/lyrics/ytmusic.ts`, `api/music/search.ts`) to TypeScript; added client-side `music-metadata` embedded lyrics reader, Zarz -> LRCLIB -> YT Music fallback pipeline, and pre-editor Check Summary screen.
- **Timeline Engine (Phase 4):** Enforced strict track order (`Camera`, `Person`, `Text`, `Media`, `Audio`), non-overlapping clip placement, magnetic snapping, pointer-capture drag/trim, horizontal virtualization, line-vs-word zoom LOD, keyframe diamonds, and keyboard shortcuts (`Space`, `S`, `Delete`, `Shift+Delete`, `Ctrl+Z/Y`, `Ctrl+C/V`, Arrow nudge).
- **Canvas Preview & Person Cutout (Phases 5-6):** Added safe-zone guides, move/scale/rotate handles, touch pinch/rotate gestures, EXIF + 2000px photo normalization, `@imgly/background-removal` Web Worker with two-stage progress and cancel, Erase/Restore `RefineCutoutModal`, linked cutout sync, and `LayersPanel` depth toggle (`Behind Person` / `In Front`).
- **Styling, Camera, Easing & Controls (Phases 7-10):** Added 40 categorized Google Fonts with search and recents, outline/shadow/glow/gradient, canvas-only glass/blur/translucent materials, Minimal/Neon/Aesthetic Glass Looks, scoped Properties (`This Word` / `This Line` / `All Lyrics`), Vzoom generator with `Apply to All Lyrics` (confirmation + 1-step undo), reusable `EasingPicker` with live animated curve preview, and unified scrubbable `NumericControl` + `ColorPicker`.
- **Real MP4 Export & Testing (Phases 11-12):** Implemented frame-by-frame WebCodecs (H.264 + AAC) + `mediabunny` MP4 export with automatic `MediaRecorder` WebM fallback, plus unit tests and Playwright E2E tests across phone, tablet, and desktop viewports.

### Removed
- Deleted monolithic `src/main.jsx` (59 KB), conflicting `src/styles.css` (77 KB), `src/capcut.css`, `src/polyfills.js`, and unused `@xzdarcy/react-timeline-editor` dependency.
