import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, ZoomIn, ZoomOut, Scissors, Trash2, Undo2, Redo2, Layers3 } from 'lucide-react';
import { useProjectStore } from './projectStore';

const BASE_PPS = 42;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const formatTime = (seconds) => {
  const safe = Math.max(0, seconds);
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(Math.floor(safe % 60)).padStart(2, '0')}.${String(Math.floor((safe % 1) * 10))}`;
};

export default function Timeline() {
  const project = useProjectStore((s) => s.project);
  const playhead = useProjectStore((s) => s.playhead);
  const zoom = useProjectStore((s) => s.zoom);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const setPlayhead = useProjectStore((s) => s.setPlayhead);
  const setZoom = useProjectStore((s) => s.setZoom);
  const selectClip = useProjectStore((s) => s.selectClip);
  const updateClip = useProjectStore((s) => s.updateClip);
  const updateClipLive = useProjectStore((s) => s.updateClipLive);
  const beginTransaction = useProjectStore((s) => s.beginTransaction);
  const commitTransaction = useProjectStore((s) => s.commitTransaction);
  const deleteClip = useProjectStore((s) => s.deleteClip);
  const splitClip = useProjectStore((s) => s.splitClip);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const past = useProjectStore((s) => s.past);
  const future = useProjectStore((s) => s.future);

  const scrollRef = useRef(null);
  const previousLyricCount = useRef(0);
  const gestureRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const [viewport, setViewport] = useState({ left: 0, width: 900 });
  const pps = BASE_PPS * zoom;
  const allClips = useMemo(() => project.tracks.flatMap((track) => track.clips.map((clip) => ({ ...clip, trackId: track.id }))), [project]);
  const selected = allClips.find((clip) => clip.id === selectedClipId);
  const maxTime = allClips.reduce((max, clip) => Math.max(max, clip.start + clip.duration + 5), Math.max(30, playhead + 10));
  const totalWidth = Math.max(viewport.width || 900, maxTime * pps);
  const visibleStart = Math.max(0, viewport.left / pps);
  const visibleEnd = (viewport.left + viewport.width) / pps;
  const rulerStep = useMemo(() => { const raw = 72 / pps; const power = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 0.001)))); const normalized = raw / power; return (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * power; }, [pps]);
  const compactLines = pps < 34;
  const visibleClips = useMemo(() => new Map(project.tracks.map((track) => {
    const visible = track.clips.filter((clip) => clip.start + clip.duration >= visibleStart && clip.start <= visibleEnd);
    if (!compactLines || track.type !== 'lyrics' && track.type !== 'text') return [track.id, visible];
    const grouped = new Map();
    for (const clip of visible) {
      const key = clip.props?.lineId || clip.id;
      const group = grouped.get(key) || [];
      group.push(clip); grouped.set(key, group);
    }
    return [track.id, [...grouped.values()].map((words) => {
      if (words.length === 1) return words[0];
      const start = Math.min(...words.map((word) => word.start));
      const end = Math.max(...words.map((word) => word.start + word.duration));
      return { ...words[0], id: words[0].id, start, duration: end - start, _lineSummary: true, _wordIds: words.map((word) => word.id), props: { ...words[0].props, label: words.map((word) => word.props?.label || '').filter(Boolean).join(' ') } };
    })];
  })), [project, visibleStart, visibleEnd, compactLines]);
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const update = () => setViewport({ left: node.scrollLeft, width: node.clientWidth || 900 });
    update();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(node);
    return () => observer?.disconnect();
  }, []);

  // On first lyric arrival, position the timeline at the first line.
  useEffect(() => {
    const lyricClips = project.tracks.filter((track) => track.type === 'lyrics' || track.type === 'text').flatMap((track) => track.clips);
    if (lyricClips.length && previousLyricCount.current === 0) {
      const first = lyricClips.reduce((a, b) => a.start <= b.start ? a : b);
      setPlayhead(first.start);
      requestAnimationFrame(() => {
        const node = scrollRef.current;
        if (node) { node.scrollLeft = Math.max(0, first.start * pps - 24); setViewport({ left: node.scrollLeft, width: node.clientWidth || 900 }); }
      });
    }
    previousLyricCount.current = lyricClips.length;
  }, [project.tracks, pps, setPlayhead]);

  // Keep the playhead in view without constantly recentering a user-controlled scroll.
  useEffect(() => {
    const node = scrollRef.current;
    if (!node || !node.clientWidth) return;
    const x = playhead * pps;
    const left = node.scrollLeft, right = left + node.clientWidth;
    const margin = Math.min(72, node.clientWidth * 0.12);
    if (x < left + margin) node.scrollLeft = Math.max(0, x - margin);
    else if (x > right - margin) node.scrollLeft = x - node.clientWidth + margin;
  }, [playhead, pps]);

  const seekFromPointer = useCallback((event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left + (scrollRef.current?.scrollLeft || 0);
    setPlayhead(Math.max(0, x / pps));
  }, [pps, setPlayhead]);

  const onClipPointerDown = (event, clip, mode) => {
    if (clip._lineSummary) { event.stopPropagation(); selectClip(clip.id); return; }
    event.stopPropagation();
    const clipElement = event.currentTarget.closest('.timeline-clip') || event.currentTarget;
    clipElement.setPointerCapture(event.pointerId);
    selectClip(clip.id);
    beginTransaction();
    gestureRef.current = { id: clip.id, mode, startX: event.clientX, originalStart: clip.start, originalDuration: clip.duration, pps };
  };

  const onClipPointerMove = (event) => {
    const gesture = gestureRef.current;
    const clipElement = event.currentTarget.closest('.timeline-clip') || event.currentTarget;
    if (!gesture || !clipElement.hasPointerCapture(event.pointerId)) return;
    const delta = (event.clientX - gesture.startX) / gesture.pps;
    if (gesture.mode === 'keyframe') {
      const nextTime = clamp(gesture.originalTime + delta, gesture.clipStart, gesture.clipEnd);
      updateClipLive(gesture.id, { keyframes: gesture.frames.map((frame) => frame.id === gesture.keyframeId ? { ...frame, time: nextTime } : frame).sort((a, b) => a.time - b.time) });
    } else if (gesture.mode === 'move') {
      updateClipLive(gesture.id, { start: Math.max(0, gesture.originalStart + delta) });
    } else if (gesture.mode === 'left') {
      const nextStart = clamp(gesture.originalStart + delta, 0, gesture.originalStart + gesture.originalDuration - 0.15);
      updateClipLive(gesture.id, { start: nextStart, duration: gesture.originalDuration + gesture.originalStart - nextStart });
    } else {
      updateClipLive(gesture.id, { duration: Math.max(0.15, gesture.originalDuration + delta) });
    }
  };

  const onKeyframePointerDown = (event, clip, frame) => {
    event.stopPropagation(); event.preventDefault();
    event.currentTarget.closest('.timeline-clip')?.setPointerCapture(event.pointerId);
    selectClip(clip.id); beginTransaction();
    gestureRef.current = { id: clip.id, mode: 'keyframe', keyframeId: frame.id, originalTime: frame.time, clipStart: clip.start, clipEnd: clip.start + clip.duration, frames: clip.keyframes || [], startX: event.clientX, pps };
  };

  const finishGesture = (event) => {
    if (!gestureRef.current) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    commitTransaction();
    gestureRef.current = null;
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || (target.tagName === 'BUTTON' && !target.classList.contains('timeline-keyframe')))) return;
      if (event.code === 'Space') {
        event.preventDefault();
        useProjectStore.getState().setPlaying(!useProjectStore.getState().playing);
        window.dispatchEvent(new CustomEvent('valolyrix:toggle-playback'));
      } else if (event.key.toLowerCase() === 's' && selectedClipId) {
        event.preventDefault();
        splitClip(selectedClipId, playhead);
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedClipId) {
        event.preventDefault();
        deleteClip(selectedClipId);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && selectedClipId) {
        const clip = useProjectStore.getState().project.tracks.flatMap((track) => track.clips).find((item) => item.id === selectedClipId);
        if (clip) {
          event.preventDefault();
          const delta = event.key === 'ArrowRight' ? 0.1 : -0.1;
          if (event.shiftKey) updateClip(clip.id, { duration: Math.max(0.15, clip.duration + delta) });
          else updateClip(clip.id, { start: Math.max(0, clip.start + delta) });
        }
      } else if (event.key === 'Escape' && gestureRef.current) {
        useProjectStore.getState().cancelTransaction();
        gestureRef.current = null;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedClipId, playhead, splitClip, deleteClip, undo, redo, updateClip]);

  const onPointerDownViewport = (event) => {
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 2) {
      const points = [...pointersRef.current.values()];
      pinchRef.current = { distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y), zoom };
    }
  };
  const onPointerMoveViewport = (event) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const points = [...pointersRef.current.values()];
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      if (pinchRef.current.distance > 0) setZoom(pinchRef.current.zoom * distance / pinchRef.current.distance);
    }
  };
  const onPointerUpViewport = (event) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
  };

  return (
    <section className="timeline timeline-editor" aria-label="Project timeline">
      <div className="timelinehead">
        <b><Layers3 /> TIMELINE <small>{project.tracks.length} tracks · {allClips.length} clips</small></b>
        <div className="timeline-actions">
          <button type="button" aria-label="Undo timeline edit" title="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo}><Undo2 /></button>
          <button type="button" aria-label="Redo timeline edit" title="Redo (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo}><Redo2 /></button>
          <button type="button" aria-label="Split selected clip" title="Split selected clip (S)" disabled={!selected || playhead <= selected.start || playhead >= selected.start + selected.duration} onClick={() => selected && splitClip(selected.id, playhead)}><Scissors /></button>
          <button type="button" aria-label="Delete selected clip" title="Delete selected clip" disabled={!selected} onClick={() => selected && deleteClip(selected.id)}><Trash2 /></button>
          <button type="button" aria-label="Zoom timeline out" title="Zoom out" onClick={() => setZoom(zoom / 1.2)}><ZoomOut /></button>
          <button type="button" aria-label="Fit whole song to timeline" title="Fit whole song" onClick={() => { const node = scrollRef.current; if (node) { const fit = clamp((node.clientWidth - 24) / (maxTime * BASE_PPS), 0.02, 5); setZoom(fit); node.scrollLeft = 0; } }}><span>FIT</span></button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Zoom timeline in" title="Zoom in" onClick={() => setZoom(zoom * 1.2)}><ZoomIn /></button>
          
        </div>
      </div>
      <div className="timelinebody timeline-editor-body">
        <div className="tracknames">
          <div className="rulerlabel">TRACKS</div>
          {project.tracks.map((track) => <label key={track.id}><span className={`track-type-dot ${track.type}`} />{track.name || track.type}</label>)}
        </div>
        <div className="trackscroll timeline-viewport" ref={scrollRef} onScroll={(event) => setViewport({ left: event.currentTarget.scrollLeft, width: event.currentTarget.clientWidth || 900 })} onPointerDown={onPointerDownViewport} onPointerMove={onPointerMoveViewport} onPointerUp={onPointerUpViewport} onPointerCancel={onPointerUpViewport}>
          <div className="trackcontent timeline-content" style={{ width: totalWidth, minHeight: 25 + project.tracks.length * 32 }}>
            <div className="ruler" role="slider" tabIndex={0} aria-label="Timeline playhead" aria-valuemin={0} aria-valuemax={Math.ceil(maxTime)} aria-valuenow={Math.round(playhead)} onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); setPlayhead(Math.max(0, playhead + (event.key === "ArrowRight" ? 0.1 : -0.1))); } }} onClick={seekFromPointer}>
              {Array.from({ length: Math.ceil(maxTime / rulerStep) + 1 }, (_, index) => <span key={index} style={{ left: index * rulerStep * pps }}>{formatTime(index * rulerStep)}</span>)}
            </div>
            {allClips.length === 0 && <div className="timeline-empty" role="status"><b>Timeline is empty</b><span>Import audio, add images, or upload lyrics to start building your video.</span></div>}
            {project.tracks.map((track) => (
              <div className="lane timeline-lane" key={track.id}>
                {(visibleClips.get(track.id) || []).map((clip) => (
                  <div
                    key={clip.id}
                    className={`timeline-clip ${selectedClipId === clip.id ? 'selected' : ''} ${clip._lineSummary ? 'timeline-line-summary' : ''} ${clip.duration * pps < 4 ? 'timeline-clip-tiny' : ''} ${clip.duration * pps < 58 ? 'timeline-clip-no-label' : ''}`}
                    style={{ left: clip.start * pps, width: Math.max(0.75, clip.duration * pps), minWidth: 0, '--clip-tint': clip.props?.color === 'green' ? '#315e4e' : clip.props?.color === 'blue' ? '#344c70' : '#49365f', '--clip-px': clip.duration * pps + 'px' }}
                    onPointerDown={(event) => onClipPointerDown(event, clip, 'move')}
                    onPointerMove={onClipPointerMove}
                    onPointerUp={finishGesture}
                    onPointerCancel={finishGesture}
                    onClick={() => selectClip(clip.id)}
                    onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectClip(clip.id); } if ((event.key === 'Delete' || event.key === 'Backspace') && clip.id === selectedClipId) { event.preventDefault(); deleteClip(clip.id); } }}
                    role="button" tabIndex={0}
                    aria-label={`${track.name || track.type}: ${clip.props?.label || 'clip'}, starts at ${formatTime(clip.start)}`}
                    title={`${clip.props?.label || 'Clip'} · ${clip.start.toFixed(2)}s · ${clip.duration.toFixed(2)}s`}
                  >
                    {!clip._lineSummary && clip.duration * pps >= 32 && <span className="trim-handle left" onPointerDown={(event) => { event.stopPropagation(); onClipPointerDown(event, clip, 'left'); }} onPointerMove={onClipPointerMove} onPointerUp={finishGesture} onPointerCancel={finishGesture} />}
                    {clip.duration * pps >= 58 && <span className="clip-label">{clip.props?.label || 'Clip'}</span>}
                    {!clip._lineSummary && clip.keyframes?.map((frame) => <button key={frame.id} type="button" className="timeline-keyframe" aria-label={`Keyframe at ${formatTime(frame.time)}: position ${Math.round(frame.x??50)}, ${Math.round(frame.y??50)}, scale ${Math.round(frame.scale??100)} percent, rotation ${Math.round(frame.rotation??0)} degrees, opacity ${Math.round((frame.opacity??1)*100)} percent`} onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); event.stopPropagation(); useProjectStore.getState().updateKeyframe(clip.id, frame.id, { time: clamp(frame.time + (event.key === "ArrowRight" ? 0.1 : -0.1), clip.start, clip.start + clip.duration) }); } }} title={'Keyframe · ' + frame.time.toFixed(2) + 's · ' + (frame.easing || 'ease-in-out')} style={{ left: (((frame.time - clip.start) / Math.max(.001, clip.duration)) * 100) + '%' }} onPointerDown={(event) => onKeyframePointerDown(event, clip, frame)} onPointerMove={onClipPointerMove} onPointerUp={finishGesture} onPointerCancel={finishGesture} />)}
                    {!clip._lineSummary && clip.duration * pps >= 32 && <span className="trim-handle right" onPointerDown={(event) => { event.stopPropagation(); onClipPointerDown(event, clip, 'right'); }} onPointerMove={onClipPointerMove} onPointerUp={finishGesture} onPointerCancel={finishGesture} />}
                  </div>
                ))}
              </div>
            ))}
            <div className="timeline-playhead" style={{ left: playhead * pps }} onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) { const rect = scrollRef.current?.getBoundingClientRect(); if (rect) setPlayhead(Math.max(0, (event.clientX - rect.left + scrollRef.current.scrollLeft) / pps)); } }} onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}>
              <span />
            </div>
          </div>
        </div>
      </div>
      <footer><span>Drag to move · edge handles to trim · S split · Delete remove · pinch to zoom</span><span>{formatTime(playhead)} / {formatTime(maxTime)}</span></footer>
    </section>
  );
}
