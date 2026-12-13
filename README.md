# ValoLyrix
A focused lyric-video editor: combine a song, synced lyrics and a photograph into a layered lyric video.

## Current foundation
- React + Vite editor shell with preview, transport and multi-track timeline
- Local audio and image import
- LRC parser; line timestamps are expanded into editable word clips
- Per-word content, timing and typography inspector
- Browser-side subject extraction using `@imgly/background-removal`
- Editable project JSON download

## Integrations still required
- YouTube Music discovery through a server-side scraper adapter (package/API details pending)
- External synced-lyrics API (details pending)
- Embedded lyric metadata parsing across FLAC, MP4 and ID3 variants
- True word-level timestamps (LRC generally timestamps lines, so the current word split is estimated)
- Correct layer compositing: original photo / lyrics / extracted subject
- Real video rendering/export pipeline (WebCodecs or FFmpeg service)

## Development
```bash
npm install
npm run dev
npm run build
```
