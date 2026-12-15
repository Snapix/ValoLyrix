# ValoLyrix — Beat-Synced Lyric Video Studio

ValoLyrix turns your photos, audio, and timed lyrics into Story/Reel (9:16), Square (1:1), or Landscape (16:9) lyric videos—featuring automatic person cutout layering so lyrics appear behind you, global camera keyframing, and frame-by-frame MP4 export directly in the browser.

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
