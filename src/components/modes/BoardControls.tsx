import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Minus,
  Pause,
  Play,
  Plus,
  Scissors,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { BoardCameraKeyframe, BoardScene, Project } from '../../types/project';
import { useProjectStore } from '../../store/useProjectStore';
import { playbackClock } from '../../engine/playbackClock';
import { sanitizeLyricText } from '../../engine/lyricText';
import { readCameraZoom } from '../../engine/boardCamera';

type EditMode = 'board' | 'camera';

interface Props {
  project: Project;
  assets: Record<string, string>;
  selectedScene: BoardScene | null;
  selectedId: string | null;
  selectedWordId: string | null;
  onSelectWord: (wordId: string | null) => void;
  editMode: EditMode;
  camera: BoardCameraKeyframe;
  onSetMode: (mode: EditMode) => void;
  onSetCamera: (patch: Partial<BoardCameraKeyframe>, history?: boolean) => void;
  onFramePhoto: (scene: BoardScene) => void;
  onAddPhoto: () => void;
  onRemovePhoto: (sceneId: string) => void;
}

const WORD_FONTS = ['Plus Jakarta Sans', 'Montserrat', 'Inter', 'Noto Sans Devanagari', 'Oswald', 'Playfair Display'];

const formatTime = (time: number) => {
  const safe = Math.max(0, Number.isFinite(time) ? time : 0);
  return `${Math.floor(safe / 60)}:${String(Math.floor(safe % 60)).padStart(2, '0')}`;
};

export function BoardControls(props: Props) {
  const {
    project,
    assets,
    selectedScene,
    selectedId,
    selectedWordId,
    onSelectWord,
    editMode,
    camera,
    onSetMode,
    onSetCamera,
    onFramePhoto,
    onAddPhoto,
    onRemovePhoto,
  } = props;

  const beginGesture = useProjectStore((s) => s.beginGesture);
  const commitGesture = useProjectStore((s) => s.commitGesture);
  const updateBoardWordState = useProjectStore((s) => s.updateBoardWordState);
  const updateBoardCamera = useProjectStore((s) => s.updateBoardCamera);
  const removeBoardCameraKeyframe = useProjectStore((s) => s.removeBoardCameraKeyframe);
  const runBoardSceneCutout = useProjectStore((s) => s.runBoardSceneCutout);
  const removeBoardSceneCutout = useProjectStore((s) => s.removeBoardSceneCutout);
  const cutoutJobs = useProjectStore((s) => s.cutoutJobs);
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const setToast = useProjectStore((s) => s.setToast);

  const [activeSheet, setActiveSheet] = useState<'photos' | 'words' | 'camera' | null>(null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [expandedLines, setExpandedLines] = useState<Record<string, boolean>>({});
  const [displayTime, setDisplayTime] = useState(playbackClock.getTime());
  const [playing, setPlaying] = useState(playbackClock.isPlaying());

  const lyricLines = useMemo(() => {
    const clips = project.tracks
      .filter((track) => track.type === 'text')
      .flatMap((track) => track.clips)
      .sort((a, b) => a.start - b.start);
    const groups = new Map<string, typeof clips>();
    for (const clip of clips) {
      const lineId = clip.lineId || clip.id;
      const current = groups.get(lineId) || [];
      current.push(clip);
      groups.set(lineId, current);
    }
    return Array.from(groups.entries()).map(([id, words]) => ({ id, words }));
  }, [project.tracks]);

  // Open words sheet smoothly when a word is tapped directly on the board
  useEffect(() => {
    if (selectedWordId && project.board.wordStates[selectedWordId]?.enabled) {
      setActiveSheet('words');
    }
  }, [selectedWordId]);

  // Throttled playbackClock subscription (no setInterval)
  useEffect(() => {
    let lastEmit = 0;
    return playbackClock.subscribe((time, state) => {
      const now = performance.now();
      if (!state.playing || state.seeking || now - lastEmit > 70) {
        lastEmit = now;
        setDisplayTime(time);
        setPlaying(state.playing);
      }
    });
  }, []);

  const lineEnabled = (line: { words: Array<{ id: string }> }) =>
    line.words.some((word) => project.board.wordStates[word.id]?.enabled);

  const toggleLine = (line: (typeof lyricLines)[number], enabled: boolean) => {
    const sceneId = selectedScene?.id || project.board.scenes[0]?.id || null;
    if (enabled && !sceneId) {
      setToast('Add a photo first before placing words.');
      setActiveSheet('photos');
      return;
    }
    beginGesture();
    line.words.forEach((word, index) =>
      updateBoardWordState(
        word.id,
        {
          enabled,
          sceneId: enabled ? sceneId : null,
          x: 50 + (index - (line.words.length - 1) / 2) * 14,
          y: 50,
          layerMode: project.board.wordStates[word.id]?.layerMode ?? 'front',
        },
        false
      )
    );
    commitGesture();
  };

  const toggleWord = (line: (typeof lyricLines)[number], wordIndex: number, enabled: boolean) => {
    const word = line.words[wordIndex];
    const sceneId = selectedScene?.id || project.board.scenes[0]?.id || null;
    if (enabled && !sceneId) {
      setToast('Add a photo first before placing words.');
      setActiveSheet('photos');
      return;
    }
    updateBoardWordState(word.id, {
      enabled,
      sceneId: enabled ? sceneId : null,
      x: 50 + (wordIndex - (line.words.length - 1) / 2) * 14,
      y: 50,
    });
    if (enabled) onSelectWord(word.id);
  };

  const hasPhotos = project.board.scenes.length > 0;
  const cameraZoom = readCameraZoom(camera);
  const cameraSmoothness =
    project.board.cameraKeyframes[0]?.easing === 'linear'
      ? 'linear'
      : project.board.cameraKeyframes[0]?.easing === 'ease-out'
        ? 'snappy'
        : 'smooth';

  const setSmoothness = (value: string) => {
    const easing = value === 'linear' ? 'linear' : value === 'snappy' ? 'ease-out' : 'ease-in-out';
    beginGesture();
    project.board.cameraKeyframes.forEach((key) => updateBoardCamera(key.time, { easing }, false));
    commitGesture();
  };

  const selectedWordState = selectedWordId ? project.board.wordStates[selectedWordId] : null;
  const selectedWordClip = selectedWordId
    ? project.tracks
        .filter((t) => t.type === 'text')
        .flatMap((t) => t.clips)
        .find((c) => c.id === selectedWordId)
    : null;

  return (
    <>
      {hasPhotos && (
        <div className="board-mode-switch" role="group" aria-label="Editing mode">
          <button
            type="button"
            data-testid="board-mode-move"
            aria-pressed={editMode === 'board'}
            className={editMode === 'board' ? 'is-active' : ''}
            onClick={() => onSetMode('board')}
          >
            Move
          </button>
          <button
            type="button"
            data-testid="board-mode-camera"
            aria-pressed={editMode === 'camera'}
            className={editMode === 'camera' ? 'is-active' : ''}
            onClick={() => onSetMode('camera')}
          >
            Camera
          </button>
        </div>
      )}

      {hasPhotos && !activeSheet && (
        <div className="board-fab-wrap">
          {showAddMenu && (
            <div className="board-add-menu">
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu(false);
                  onAddPhoto();
                }}
              >
                <ImagePlus className="h-4 w-4 text-[var(--m3-primary)]" /> Add photo
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu(false);
                  if (lyricLines.length) setActiveSheet('words');
                  else setShowImportModal(true);
                }}
              >
                <Type className="h-4 w-4 text-[var(--m3-secondary)]" /> Add words
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu(false);
                  onSetMode('camera');
                  onSetCamera({ x: camera.x, y: camera.y, scale: cameraZoom, zoom: cameraZoom, rotation: camera.rotation }, true);
                  setToast('Camera keyframe saved');
                }}
              >
                <Camera className="h-4 w-4 text-[var(--m3-tertiary)]" /> Set camera
              </button>
            </div>
          )}
          <button
            type="button"
            className="board-add-fab"
            aria-label="Add"
            aria-expanded={showAddMenu}
            onClick={() => setShowAddMenu((open) => !open)}
          >
            <Plus className="h-6 w-6" />
          </button>
        </div>
      )}

      {hasPhotos && (
        <div className="board-desktop-zoom">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => window.dispatchEvent(new CustomEvent('valolyrix-board-zoom', { detail: 1 }))}
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => window.dispatchEvent(new CustomEvent('valolyrix-board-zoom', { detail: -1 }))}
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>
      )}

      {hasPhotos && (
        <div className="board-transport">
          <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => playbackClock.toggle()}>
            {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          </button>
          <span className="board-time">
            {formatTime(displayTime)} / {formatTime(project.duration)}
          </span>
          <input
            aria-label="Playback position"
            type="range"
            min="0"
            max={Math.max(0.1, project.duration)}
            step="0.01"
            value={Math.min(displayTime, project.duration)}
            onChange={(event) => playbackClock.seek(Number(event.target.value))}
          />
          {editMode === 'camera' && (
            <button
              type="button"
              data-testid="board-set-camera-btn"
              className="board-set-camera"
              onClick={() => {
                onSetCamera({ x: camera.x, y: camera.y, scale: cameraZoom, zoom: cameraZoom, rotation: camera.rotation }, true);
                setToast('Camera frame saved');
              }}
            >
              Set camera
            </button>
          )}
        </div>
      )}

      {hasPhotos && (
        <div className="board-actions">
          {(['photos', 'words', 'camera'] as const).map((sheet) => (
            <button
              key={sheet}
              type="button"
              data-testid={`board-tab-${sheet}`}
              aria-pressed={activeSheet === sheet}
              className={activeSheet === sheet ? 'is-active' : ''}
              onClick={() => setActiveSheet((current) => (current === sheet ? null : sheet))}
            >
              {sheet[0].toUpperCase() + sheet.slice(1)}
            </button>
          ))}
        </div>
      )}

      {activeSheet && (
        <section className="board-sheet" role="region" aria-label={`${activeSheet} panel`}>
          <div className="board-sheet-handle" />
          <div className="board-sheet-header">
            <h2>{activeSheet === 'photos' ? 'Photos' : activeSheet === 'words' ? 'Words' : 'Camera'}</h2>
            <button type="button" aria-label="Close panel" onClick={() => setActiveSheet(null)}>
              <X className="h-5 w-5" />
            </button>
          </div>

          {activeSheet === 'photos' && (
            <div className="flex flex-col gap-3">
              <div className="board-photo-list">
                {project.board.scenes.map((scene) => {
                  const thumb = scene.thumbUrl || assets[scene.thumbnailKey || ''] || scene.photoUrl || assets[scene.assetKey || ''];
                  const job = cutoutJobs[scene.id];
                  const busy = job?.stage === 'downloading' || job?.stage === 'processing';
                  return (
                    <article key={scene.id} className={`board-photo-card${selectedId === scene.id ? ' is-selected' : ''}`}>
                      <button type="button" className="board-photo-select" onClick={() => onFramePhoto(scene)}>
                        {thumb ? (
                          <img src={thumb} alt={scene.name} loading="lazy" />
                        ) : (
                          <div className="flex h-[76px] w-full items-center justify-center rounded-[8px] bg-[var(--m3-surface-container-highest)] text-[10px] text-[var(--m3-outline)]">
                            {scene.name}
                          </div>
                        )}
                        <span>{scene.name}</span>
                      </button>

                      <div className="flex items-center gap-1">
                        {scene.cutoutUrl ? (
                          <button
                            type="button"
                            onClick={() => removeBoardSceneCutout(scene.id)}
                            className="m3-btn m3-btn-tonal min-h-[36px] flex-1 px-2 text-[11px]"
                            title="Remove person cutout"
                          >
                            <Scissors className="h-3.5 w-3.5" /> Cutout On
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runBoardSceneCutout(scene.id)}
                            className="m3-btn m3-btn-secondary min-h-[36px] flex-1 px-2 text-[11px]"
                            title="Extract person for behind-person text"
                          >
                            <Scissors className="h-3.5 w-3.5" /> {busy ? 'Working…' : 'Cutout'}
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Remove ${scene.name}`}
                          onClick={() => onRemovePhoto(scene.id)}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-0 bg-transparent text-[var(--m3-error)] hover:bg-[var(--m3-surface-container-highest)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
              <button type="button" onClick={onAddPhoto} className="m3-btn m3-btn-tonal w-full min-h-[44px] text-xs">
                <ImagePlus className="h-4 w-4" /> Add photos
              </button>
            </div>
          )}

          {activeSheet === 'words' && (
            <div className="flex flex-col gap-3">
              {selectedWordId && selectedWordState?.enabled && selectedWordClip && (
                <div className="rounded-[16px] bg-[var(--m3-surface-container-high)] p-3 border border-[var(--m3-primary)]">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="truncate font-display text-xs font-bold text-[var(--m3-primary)]">
                      Selected: "{sanitizeLyricText(selectedWordClip.text || selectedWordClip.name)}"
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectWord(null)}
                      className="text-xs text-[var(--m3-outline)] border-0 bg-transparent p-1"
                      aria-label="Close word style"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <select
                      aria-label="Word font"
                      value={selectedWordState.style.font}
                      onChange={(e) => updateBoardWordState(selectedWordId, { style: { ...selectedWordState.style, font: e.target.value } })}
                      className="m3-input min-h-[38px] text-xs"
                    >
                      {WORD_FONTS.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        aria-label="Word color"
                        value={selectedWordState.style.color}
                        onChange={(e) => updateBoardWordState(selectedWordId, { style: { ...selectedWordState.style, color: e.target.value } })}
                        className="h-9 w-10 rounded-[8px] border border-[var(--m3-outline-variant)] bg-transparent p-0.5"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateBoardWordState(selectedWordId, {
                            layerMode: selectedWordState.layerMode === 'behind' ? 'front' : 'behind',
                          })
                        }
                        className="m3-chip flex-1 min-h-[36px] text-[11px]"
                      >
                        {selectedWordState.layerMode === 'behind' ? 'Behind' : 'In front'}
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-3 text-[11px] text-[var(--m3-on-surface-variant)]">
                    <label className="flex flex-col gap-1">
                      <span>Scale ({Math.round((selectedWordState.scale ?? 1) * 100)}%)</span>
                      <input
                        type="range"
                        min="0.4"
                        max="2.5"
                        step="0.05"
                        value={selectedWordState.scale ?? 1}
                        onChange={(e) => updateBoardWordState(selectedWordId, { scale: Number(e.target.value) }, false)}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span>Rotate ({Math.round(selectedWordState.rotation ?? 0)}°)</span>
                      <input
                        type="range"
                        min="-45"
                        max="45"
                        step="1"
                        value={selectedWordState.rotation ?? 0}
                        onChange={(e) => updateBoardWordState(selectedWordId, { rotation: Number(e.target.value) }, false)}
                      />
                    </label>
                  </div>
                </div>
              )}

              <div className="board-words-list">
                {lyricLines.map((line) => {
                  const enabled = lineEnabled(line);
                  const expanded = Boolean(expandedLines[line.id]);
                  return (
                    <article key={line.id} className="board-word-line">
                      <div className="board-word-line-main">
                        <button type="button" className="board-word-preview" onClick={() => toggleLine(line, !enabled)}>
                          {line.words.map((word) => sanitizeLyricText(word.text || word.name)).join(' ')}
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={`Show line on board`}
                          className="m3-switch"
                          onClick={() => toggleLine(line, !enabled)}
                        />
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-label={expanded ? 'Hide words' : 'Show words'}
                          onClick={() => setExpandedLines((v) => ({ ...v, [line.id]: !v[line.id] }))}
                          className="flex h-9 w-9 items-center justify-center rounded-full border-0 bg-transparent text-[var(--m3-on-surface-variant)]"
                        >
                          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </button>
                      </div>
                      {expanded && (
                        <div className="board-word-chips">
                          {line.words.map((word, index) => {
                            const isWordOn = Boolean(project.board.wordStates[word.id]?.enabled);
                            return (
                              <button
                                key={word.id}
                                type="button"
                                aria-pressed={isWordOn}
                                className={`m3-chip min-h-[38px] text-xs ${isWordOn ? 'is-active' : ''}`}
                                onClick={() => toggleWord(line, index, !isWordOn)}
                              >
                                {sanitizeLyricText(word.text || word.name)}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  );
                })}
                {!lyricLines.length && (
                  <p className="text-sm text-[var(--m3-on-surface-variant)]">
                    Import or paste lyrics to place words on the board.
                  </p>
                )}
              </div>
            </div>
          )}

          {activeSheet === 'camera' && (
            <div className="board-camera-list">
              {project.board.cameraKeyframes.map((key) => {
                const nearest = project.board.scenes.reduce<BoardScene | null>(
                  (best, scene) =>
                    !best || Math.hypot(scene.x - key.x, scene.y - key.y) < Math.hypot(best.x - key.x, best.y - key.y)
                      ? scene
                      : best,
                  null
                );
                const thumb = nearest
                  ? nearest.thumbUrl || assets[nearest.thumbnailKey || ''] || nearest.photoUrl || assets[nearest.assetKey || '']
                  : null;
                return (
                  <article key={key.id} className="board-camera-item">
                    <div className="board-camera-thumb">{thumb && <img src={thumb} alt="" />}</div>
                    <div className="min-w-0 flex-1">
                      <div className="tabular-nums text-xs font-bold">{formatTime(key.time)}</div>
                      <div className="text-[11px] text-[var(--m3-outline)]">
                        Zoom {Math.round(readCameraZoom(key) * 100)}%
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playbackClock.seek(key.time);
                        onSetMode('camera');
                      }}
                      className="m3-btn m3-btn-tonal min-h-[38px] px-3 text-xs"
                    >
                      Go
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete camera move at ${formatTime(key.time)}`}
                      onClick={() => removeBoardCameraKeyframe(key.id)}
                      className="flex h-10 w-10 items-center justify-center rounded-full border-0 bg-transparent text-[var(--m3-error)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </article>
                );
              })}
              {!project.board.cameraKeyframes.length && (
                <p className="text-sm text-[var(--m3-on-surface-variant)]">
                  Switch to Camera mode, frame a shot, and tap Set camera.
                </p>
              )}
              <label className="board-smoothness">
                <span className="font-medium text-[var(--m3-on-surface)]">Movement style</span>
                <select
                  value={cameraSmoothness}
                  onChange={(event) => setSmoothness(event.target.value)}
                  className="m3-input w-32 min-h-[42px] text-xs"
                >
                  <option value="smooth">Smooth</option>
                  <option value="snappy">Snappy</option>
                  <option value="linear">Linear</option>
                </select>
              </label>
            </div>
          )}
        </section>
      )}
    </>
  );
}
