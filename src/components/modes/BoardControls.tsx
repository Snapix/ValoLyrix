import React, { useEffect, useMemo, useState } from 'react';
import { Camera, ImagePlus, Pause, Play, Plus, Trash2 } from 'lucide-react';
import type { BoardCameraKeyframe, BoardScene, Project } from '../../types/project';
import { useProjectStore } from '../../store/useProjectStore';
import { playbackClock } from '../../engine/playbackClock';
import { sanitizeLyricText } from '../../engine/lyricText';

type EditMode = 'board' | 'camera';
interface Props {
  project: Project;
  assets: Record<string, string>;
  selectedScene: BoardScene | null;
  selectedId: string | null;
  editMode: EditMode;
  camera: BoardCameraKeyframe;
  onSetMode: (mode: EditMode) => void;
  onSetCamera: (patch: Partial<BoardCameraKeyframe>, history?: boolean) => void;
  onFramePhoto: (scene: BoardScene) => void;
  onAddPhoto: () => void;
  onRemovePhoto: (sceneId: string) => void;
}

const formatTime = (time: number) => {
  const safe = Math.max(0, Number.isFinite(time) ? time : 0);
  return Math.floor(safe / 60) + ':' + String(Math.floor(safe % 60)).padStart(2, '0');
};

export function BoardControls(props: Props) {
  const {
    project, assets, selectedScene, selectedId, editMode, camera,
    onSetMode, onSetCamera, onFramePhoto, onAddPhoto, onRemovePhoto,
  } = props;
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const commitGesture = useProjectStore((s) => s.commitGesture);
  const updateBoardWordState = useProjectStore((s) => s.updateBoardWordState);
  const updateBoardCamera = useProjectStore((s) => s.updateBoardCamera);
  const removeBoardCameraKeyframe = useProjectStore((s) => s.removeBoardCameraKeyframe);
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const setToast = useProjectStore((s) => s.setToast);
  const [activeSheet, setActiveSheet] = useState<'photos' | 'words' | 'camera' | null>(null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [expandedLines, setExpandedLines] = useState<Record<string, boolean>>({});
  const [displayTime, setDisplayTime] = useState(playbackClock.getTime());
  const [playing, setPlaying] = useState(playbackClock.isPlaying());

  const lyricLines = useMemo(() => {
    const clips = project.tracks.filter((track) => track.type === 'text').flatMap((track) => track.clips).sort((a, b) => a.start - b.start);
    const groups = new Map<string, typeof clips>();
    for (const clip of clips) {
      const lineId = clip.lineId || clip.id;
      const current = groups.get(lineId) || [];
      current.push(clip);
      groups.set(lineId, current);
    }
    return Array.from(groups.entries()).map(([id, words]) => ({ id, words }));
  }, [project.tracks]);

  const wordStateCount = Object.keys(project.board.wordStates || {}).length;
  useEffect(() => {
    if (!project.board.scenes.length || !lyricLines.length || wordStateCount > 0) return;
    const first = lyricLines[0];
    const sceneId = project.board.scenes[0].id;
    beginGesture();
    first.words.forEach((word, index) => updateBoardWordState(word.id, {
      enabled: true,
      sceneId,
      x: 50 + (index - (first.words.length - 1) / 2) * 7,
      y: 50,
    }, false));
    commitGesture();
  }, [project.board.scenes.length, lyricLines, wordStateCount, beginGesture, commitGesture, updateBoardWordState]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setDisplayTime(playbackClock.getTime());
      setPlaying(playbackClock.isPlaying());
    }, 80);
    return () => window.clearInterval(id);
  }, []);

  const lineEnabled = (line: { words: Array<{ id: string }> }) => line.words.some((word) => project.board.wordStates[word.id]?.enabled);
  const toggleLine = (line: typeof lyricLines[number], enabled: boolean) => {
    const sceneId = selectedScene?.id || project.board.scenes[0]?.id || null;
    if (enabled && !sceneId) {
      setToast('Add a photo before placing words on the board.');
      setActiveSheet('photos');
      return;
    }
    beginGesture();
    line.words.forEach((word, index) => updateBoardWordState(word.id, {
      enabled,
      sceneId: enabled ? sceneId : null,
      x: 50 + (index - (line.words.length - 1) / 2) * 7,
      y: 50,
    }, false));
    commitGesture();
  };
  const toggleWord = (line: typeof lyricLines[number], wordIndex: number, enabled: boolean) => {
    const word = line.words[wordIndex];
    const sceneId = selectedScene?.id || project.board.scenes[0]?.id || null;
    if (enabled && !sceneId) {
      setToast('Add a photo before placing words on the board.');
      setActiveSheet('photos');
      return;
    }
    updateBoardWordState(word.id, {
      enabled,
      sceneId: enabled ? sceneId : null,
      x: 50 + (wordIndex - (line.words.length - 1) / 2) * 7,
      y: 50,
    });
  };

  const hasPhotos = project.board.scenes.length > 0;
  const cameraSmoothness = project.board.cameraKeyframes[0]?.easing === 'linear'
    ? 'linear'
    : project.board.cameraKeyframes[0]?.easing === 'ease-out' ? 'snappy' : 'smooth';
  const setSmoothness = (value: string) => {
    const easing = value === 'linear' ? 'linear' : value === 'snappy' ? 'ease-out' : 'ease-in-out';
    beginGesture();
    project.board.cameraKeyframes.forEach((key) => updateBoardCamera(key.time, { easing }, false));
    commitGesture();
  };

  return <>
    {hasPhotos && <div className="board-mode-switch" role="group" aria-label="Editing mode">
      <button type="button" aria-pressed={editMode === 'board'} className={editMode === 'board' ? 'is-active' : ''} onClick={() => onSetMode('board')}>Move</button>
      <button type="button" aria-pressed={editMode === 'camera'} className={editMode === 'camera' ? 'is-active' : ''} onClick={() => onSetMode('camera')}>Camera</button>
    </div>}

    {hasPhotos && !activeSheet && <div className="board-fab-wrap">
      {showAddMenu && <div className="board-add-menu">
        <button type="button" onClick={() => { setShowAddMenu(false); onAddPhoto(); }}><ImagePlus className="h-4 w-4" />Add photo</button>
        <button type="button" onClick={() => { setShowAddMenu(false); if (lyricLines.length) setActiveSheet('words'); else setShowImportModal(true); }}><span className="font-bold">T</span>Add words</button>
      </div>}
      <button type="button" className="board-add-fab" aria-label="Add" aria-expanded={showAddMenu} onClick={() => setShowAddMenu((open) => !open)}><Plus className="h-6 w-6" /></button>
    </div>}

    {hasPhotos && <div className="board-desktop-zoom">
      <button type="button" aria-label="Zoom out" onClick={() => window.dispatchEvent(new CustomEvent('valolyrix-board-zoom', { detail: -1 }))}>−</button>
      <button type="button" aria-label="Zoom in" onClick={() => window.dispatchEvent(new CustomEvent('valolyrix-board-zoom', { detail: 1 }))}>+</button>
    </div>}

    {hasPhotos && <div className="board-transport">
      <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => playbackClock.toggle()}>{playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}</button>
      <span className="board-time">{formatTime(displayTime)} / {formatTime(project.duration)}</span>
      <input aria-label="Playback position" type="range" min="0" max={Math.max(0.1, project.duration)} step="0.01" value={Math.min(displayTime, project.duration)} onChange={(event) => playbackClock.seek(Number(event.target.value))} />
      {editMode === 'camera' && <button type="button" className="board-set-camera" onClick={() => onSetCamera({ x: camera.x, y: camera.y, scale: camera.scale, rotation: camera.rotation }, true)}>Set camera</button>}
    </div>}

    {hasPhotos && <div className="board-actions">
      {(['photos', 'words', 'camera'] as const).map((sheet) => <button key={sheet} type="button" aria-pressed={activeSheet === sheet} className={activeSheet === sheet ? 'is-active' : ''} onClick={() => setActiveSheet((current) => current === sheet ? null : sheet)}>{sheet[0].toUpperCase() + sheet.slice(1)}</button>)}
    </div>}

    {activeSheet && <section className="board-sheet" role="region" aria-label={activeSheet + ' panel'}>
      <div className="board-sheet-handle" />
      <div className="board-sheet-header"><h2>{activeSheet === 'photos' ? 'Photos' : activeSheet === 'words' ? 'Words' : 'Camera'}</h2><button type="button" aria-label="Close panel" onClick={() => setActiveSheet(null)}>×</button></div>
      {activeSheet === 'photos' && <div className="board-photo-list">
        {project.board.scenes.map((scene) => <article key={scene.id} className={'board-photo-card' + (selectedId === scene.id ? ' is-selected' : '')}>
          <button type="button" className="board-photo-select" onClick={() => onFramePhoto(scene)}><img src={assets[scene.thumbnailKey || ''] || assets[scene.assetKey || ''] || scene.photoUrl} alt="" /><span>{scene.name}</span></button>
          <button type="button" className="board-remove" onClick={() => onRemovePhoto(scene.id)}><Trash2 className="h-4 w-4" /><span>Remove</span></button>
        </article>)}
      </div>}
      {activeSheet === 'words' && <div className="board-words-list">
        {lyricLines.map((line) => <article key={line.id} className="board-word-line">
          <div className="board-word-line-main">
            <button type="button" className="board-word-preview" onClick={() => toggleLine(line, true)}>{line.words.map((word) => sanitizeLyricText(word.text || word.name)).join(' ')}</button>
            <label className="board-show-toggle"><input type="checkbox" checked={lineEnabled(line)} onChange={(event) => toggleLine(line, event.target.checked)} />Show on board</label>
            <button type="button" className="board-word-expander" aria-expanded={Boolean(expandedLines[line.id])} onClick={() => setExpandedLines((value) => ({ ...value, [line.id]: !value[line.id] }))}>Words {expandedLines[line.id] ? '−' : '+'}</button>
          </div>
          {expandedLines[line.id] && <div className="board-word-chips">{line.words.map((word, index) => <label key={word.id} className="board-word-chip"><input type="checkbox" checked={Boolean(project.board.wordStates[word.id]?.enabled)} onChange={(event) => toggleWord(line, index, event.target.checked)} />{sanitizeLyricText(word.text || word.name)}</label>)}</div>}
        </article>)}
        {!lyricLines.length && <p className="text-sm text-text-secondary">Import a song with lyrics to add words.</p>}
      </div>}
      {activeSheet === 'camera' && <div className="board-camera-list">
        {project.board.cameraKeyframes.map((key) => {
          const nearest = project.board.scenes.reduce<BoardScene | null>((best, scene) => !best || Math.hypot(scene.x - key.x, scene.y - key.y) < Math.hypot(best.x - key.x, best.y - key.y) ? scene : best, null);
          return <article key={key.id} className="board-camera-item"><div className="board-camera-thumb">{nearest && <img src={assets[nearest.assetKey || ''] || nearest.photoUrl} alt="" />}</div><span>{formatTime(key.time)}</span><button type="button" onClick={() => { playbackClock.seek(key.time); onSetMode('camera'); }}>Go</button><button type="button" aria-label={'Delete camera move at ' + formatTime(key.time)} onClick={() => removeBoardCameraKeyframe(key.id)}><Trash2 className="h-4 w-4" /></button></article>;
        })}
        {!project.board.cameraKeyframes.length && <p className="text-sm text-text-secondary">Set the camera at different times to create a move.</p>}
        <label className="board-smoothness">Smoothness<select value={cameraSmoothness} onChange={(event) => setSmoothness(event.target.value)}><option value="smooth">Smooth</option><option value="snappy">Snappy</option><option value="linear">Linear</option></select></label>
      </div>}
    </section>}
  </>;
}
