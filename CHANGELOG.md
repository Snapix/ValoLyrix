# Changelog

## 2.0.0 — CapCut-Style UI Makeover & Live Preview Box Selectors

### Added
- **Live Preview Box Selectors (`src/components/ui/LivePreviewGrid.tsx`):** Every selector across the studio now displays a real-time visual or looping animated preview directly inside its tile:
  - **Fonts Grid:** 44 Google Fonts rendered in their actual typeface (lazy-loaded on scroll) + **`+ Import`** custom font tile (`.ttf`, `.otf`, `.woff`, `.woff2` via `FontFace` API).
  - **Templates / Looks Grid:** 14 CapCut-inspired templates (`Default`, `BIG NEWS`, `Weekend`, `LIVE BADGE`, `Day One`, `WOW!`, `ROAD TRIP`, `Cheers`, `Neon Pulse`, `Aesthetic Glass`, `TOP 5`, `Sunday`, `Oh no!`, `Cyber Glitch`) filtered by `Trending`, `Bold`, `Script`, `Labels`, `Fun`.
  - **Text Effects Grid:** 16 live visual text effect boxes (added `Glitch`, `Fire Glow`, `Frost Ice`, `Gold Foil`, `Sticker`).
  - **Text Animations & Highlight Grid:** 13 live looping text animation boxes (added `Glitch In`, `Elastic Pop`) + 4 live looping highlight mode boxes (`Karaoke`, `Pop-In`, `Fade`, `Typewriter`).
  - **Photo Motion & Transitions Grids:** 8 live looping photo motion boxes (added `Ken Burns`, `Beat Pulse`) + 15 live looping A→B transition boxes.
  - **Scene & Color Effects Grid:** 9 real-time canvas post-processing filters (`Original`, `Vignette`, `Film Grain`, `Sunset`, `Cyber Teal`, `B&W Noir`, `VHS Scan`, `Dream Bloom`, `Prism Edge`) with adjustable intensity, rendered identically in both live preview and MP4 export.
  - **Visual Easing Grid:** Upgraded `EasingPicker` with an expandable SVG curve grid alongside the live looping dot + curve inspector.
- **UI Makeover & Rearrangement:** Sleek flat-dark CapCut-inspired palette (`#0a0b0e` / `#13151a` / `#1c1f26`, crisp `#00d4c8` cyan-teal accent), streamlined `TopBar` with `1080P ▾` quick aspect/FPS popover and bright `Export` button, and unified 5-tab Text Studio (`Templates | Fonts | Styles | Effects | Animations`) with inline `Enter text` bar.

### Fixed
- Removed duplicate `hydrate()` call in `EditorShell.tsx` (already executed once in `App.tsx`), preventing redundant IndexedDB reloads on editor open.
- Synced all newly added effects, animations, and motions into `drawFrame.ts` so preview and MP4 export match frame-for-frame.
