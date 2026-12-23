# ValoLyrix — Beat-Synced Lyric Video Studio

ValoLyrix turns your photos, audio, and timed lyrics into Story/Reel (9:16), Square (1:1), or Landscape (16:9) lyric videos—featuring automatic person cutout layering so lyrics appear behind you, global camera keyframing, and frame-by-frame MP4 export directly in the browser.

## Board camera coordinate model

The Board is a flat world measured in board units. The camera is persisted as
`{ x, y, scale, rotation }`: `x` and `y` are the world point at the centre
of the exported frame, and `scale` is zoom (`1` means the base export-frame
width). The persisted field name remains `scale` for backwards compatibility.

The export frame keeps the project's aspect ratio (9:16 by default). The editor
viewport has a separate view transform that is never included in export. In
Camera mode the editor view follows the camera; dragging moves the camera and
pinching changes camera zoom. In Move mode, dragging a photo or lyric word moves
that item, while empty-board drags pan the editor view. Pointer deltas are
converted to world units by dividing by the current editor-view zoom.

Camera moves are interpolated between time-based camera positions with the
selected easing curve. Before the first move and after the last move, the
nearest endpoint is held. Preview and export both prepare the same ephemeral
baked Board snapshot and render through the shared `drawFrame` path; this does
not rewrite the user's saved project.

## Tech Stack
- **Frontend:** Vite 6, React 18, TypeScript, Tailwind CSS, Zustand
- **Media & AI:** WebCodecs + `mediabunny` (MP4 muxing), `@imgly/background-removal` (in-browser Web Worker), `music-metadata`, `idb` (IndexedDB)
- **Serverless API (Vercel):** TypeScript functions in `api/` integrating Zarz Apple Music word-timed lyrics, LRCLIB, and `ytmusic-api`

## Local Setup

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

## Scripts
- `npm run dev` — Start Vite development server
- `npm run typecheck` — Run strict TypeScript type checking (`tsc --noEmit`)
- `npm run build` — Typecheck and build production bundle to `dist/`
- `npm run test:unit` — Run engine unit tests (`camera`, `timelineRules`, `vzoom`)
- `npm run test:e2e` — Run Playwright tests across phone (`390x844`), tablet (`768x1024`), and desktop (`1440x900`)

## Environment Variables
No mandatory API keys are required out of the box—the `api/` serverless endpoints query public lyric/metadata backends (`api.zarz.moe`, `lrclib.net`, and `ytmusic-api`).

## Deploying to Vercel
1. Push this repository to GitHub (`valolyrix`).
2. Import the project in Vercel (Framework Preset: **Vite**).
3. `vercel.json` is preconfigured with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless` headers for WebCodecs/Worker performance, along with `/api/*` routing.
4. Click **Deploy**.
