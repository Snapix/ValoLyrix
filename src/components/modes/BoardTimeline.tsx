import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Pause, Play, ZoomIn, ZoomOut } from 'lucide-react';
import type { BoardScene, Project } from '../../types/project';
import { playbackClock } from '../../engine/playbackClock';
import { useProjectStore } from '../../store/useProjectStore';

type TimelineTab = 'scenes' | 'camera' | 'lyrics' | 'audio';
interface Props { project: Project; selectedSceneId: string | null; onSelectScene: (scene: BoardScene) => void; }

export function BoardTimeline({ project, selectedSceneId, onSelectScene }: Props) {
  const selectClip = useProjectStore((state) => state.selectClip);
  const [time, setTime] = useState(playbackClock.getTime());
  const [playing, setPlaying] = useState(playbackClock.isPlaying());
  const [tab, setTab] = useState<TimelineTab>('scenes');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [snap, setSnap] = useState(true);
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
  const [pps, setPps] = useState(42);
  const duration = Math.max(0.1, project.duration, playbackClock.getDuration());
  const width = Math.max(480, duration * pps);
  useEffect(() => playbackClock.subscribe((next, state) => { setTime(next); setPlaying(state.playing); }), []);

  const review = project.boardView === 'review' ? project.bakedBoard : null;
  const cameraKeys = review?.cameraKeyframes ?? project.board.cameraKeyframes;
  const sceneRows = review
    ? review.scenes.map((clip) => ({ scene: clip.scene, start: clip.start, end: clip.start + clip.duration }))
    : project.board.scenes.map((scene, index) => ({
      scene,
      start: project.board.cameraKeyframes.find((key) => key.sceneId === scene.id)?.time ?? project.board.cameraKeyframes[index]?.time ?? index * duration / Math.max(1, project.board.scenes.length),
      end: project.board.cameraKeyframes[index + 1]?.time ?? duration,
    }));
  const lines = useMemo(() => {
    const words = review
      ? review.words.map((word) => ({ id: word.id, text: word.text, start: word.start, lineId: word.lineId, enabled: true, placed: true }))
      : project.tracks.filter((track) => track.type === 'text').flatMap((track) => track.clips.map((word) => ({
        id: word.id, text: word.text, start: word.start, lineId: word.lineId ?? word.id,
        enabled: Boolean(project.board.wordStates[word.id]?.enabled), placed: Boolean(project.board.wordStates[word.id]?.sceneId),
      })));
    const groups = new Map<string, typeof words>();
    words.forEach((word) => { const key = word.lineId ?? word.id; groups.set(key, [...(groups.get(key) ?? []), word]); });
    return [...groups.entries()].map(([id, items]) => ({ id, words: items.sort((a, b) => a.start - b.start) }))
      .sort((a, b) => (a.words[0]?.start ?? 0) - (b.words[0]?.start ?? 0));
  }, [project.tracks, project.board, review]);

  const seek = (raw: number) => {
    let next = Math.max(0, Math.min(duration, raw));
    if (snap) {
      const anchors = cameraKeys.map((key) => key.time);
      if (project.song?.bpm && project.song.bpm > 0) {
        const beat = 60 / project.song.bpm;
        for (let beatTime = 0; beatTime <= duration; beatTime += beat) anchors.push(beatTime);
      }
      const nearest = anchors.reduce<number | null>((best, value) => best === null || Math.abs(value - next) < Math.abs(best - next) ? value : best, null);
      if (nearest !== null && Math.abs(nearest - next) < 0.12) next = nearest;
    }
    playbackClock.seek(next);
  };
  const lane = (name: TimelineTab, children: ReactNode) => <div className={`${tab === name ? 'block' : 'hidden'} md:block border-t border-border-strong`}>
    <div className="flex min-h-10"><div className="sticky left-0 z-20 flex w-20 shrink-0 items-center border-r border-border-strong bg-bg-surface px-2 text-[10px] font-semibold uppercase text-text-muted">{name}</div>
      <div className="min-w-0 flex-1 overflow-x-auto"><div className="relative h-10" style={{ width }}>{children}<div className="pointer-events-none absolute inset-y-0 border-l border-accent" style={{ left: time * pps }} /></div></div>
    </div>
  </div>;
  const tabs: TimelineTab[] = ['scenes', 'camera', 'lyrics', 'audio'];

  return <section className="z-30 flex max-h-[42dvh] min-h-[176px] shrink-0 flex-col border-t border-border-strong bg-bg-base text-text-primary md:max-h-[250px]">
    <div className="flex min-h-11 shrink-0 items-center gap-1 border-b border-border-strong bg-bg-surface px-2">
      <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => playing ? playbackClock.pause() : playbackClock.play()} className="touch-target flex h-11 w-11 shrink-0 items-center justify-center border border-border-strong">{playing ? <Pause size={16} /> : <Play size={16} />}</button>
      <span className="w-[88px] shrink-0 font-mono text-[10px] text-text-secondary">{time.toFixed(2)} / {duration.toFixed(1)}s</span>
      <input aria-label="Playhead" type="range" min="0" max={duration} step="0.01" value={Math.min(time, duration)} onChange={(event) => seek(Number(event.target.value))} className="min-w-0 flex-1 accent-white" />
      <button type="button" aria-pressed={snap} onClick={() => setSnap((value) => !value)} className={`min-h-11 shrink-0 border px-2 text-[10px] ${snap ? 'border-accent text-white' : 'border-border-strong text-text-muted'}`}>Snap {snap ? 'On' : 'Off'}</button>
      <button type="button" aria-label="Zoom out" onClick={() => setPps((value) => Math.max(12, value / 1.25))} className="touch-target flex h-11 w-9 shrink-0 items-center justify-center border border-border-strong"><ZoomOut size={14} /></button>
      <button type="button" aria-label="Zoom in" onClick={() => setPps((value) => Math.min(180, value * 1.25))} className="touch-target flex h-11 w-9 shrink-0 items-center justify-center border border-border-strong"><ZoomIn size={14} /></button>
    </div>
    <div className="flex min-h-10 shrink-0 gap-1 overflow-x-auto px-2 md:hidden">{tabs.map((item) => <button key={item} type="button" onClick={() => setTab(item)} aria-pressed={tab === item} className={`min-h-10 border px-3 text-xs capitalize ${tab === item ? 'border-accent bg-bg-active text-white' : 'border-border-strong text-text-secondary'}`}>{item}</button>)}</div>
    <div className="min-h-0 flex-1 overflow-y-auto">
      {lane('scenes', sceneRows.map(({ scene, start, end }, index) => { return <button key={scene.id} type="button" onClick={() => onSelectScene(scene)} className={`absolute inset-y-1 flex items-center gap-1 overflow-hidden border px-1 text-left text-[10px] ${selectedSceneId === scene.id ? 'border-accent bg-bg-active' : 'border-border bg-bg-surface'}`} style={{ left: start * pps, width: Math.max(44, (end - start) * pps) }}><img src={scene.photoUrl} alt="" className="h-7 w-8 shrink-0 object-cover" /><span className="truncate">{index + 1}. {scene.name}</span></button>; }))}
      {lane('camera', <><div className="absolute left-0 right-0 top-1/2 border-t border-dashed border-border-strong" />{cameraKeys.map((key) => <button key={key.id} type="button" aria-label={`Camera keyframe ${key.time.toFixed(2)} seconds`} onClick={() => { setSelectedCameraId(key.id); seek(key.time); }} className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-black ${selectedCameraId === key.id ? 'bg-accent' : 'bg-white'}`} style={{ left: key.time * pps }} />)}</>)}
      {lane('lyrics', <div className="flex min-h-10 items-center gap-1 px-1" style={{ width }}>{lines.length === 0 && <span className="text-[10px] text-text-muted">No imported lyrics</span>}{lines.map((line) => <div key={line.id} className="flex shrink-0 items-center gap-1"><button type="button" onClick={() => setExpanded((value) => ({ ...value, [line.id]: !value[line.id] }))} className="min-h-8 max-w-28 truncate border border-border-strong px-2 text-[10px]">{line.words.map((word) => word.text ?? word.name).join(' ')} {expanded[line.id] ? '−' : '+'}</button>{expanded[line.id] && line.words.map((word) => { return <button key={word.id} type="button" onClick={() => { seek(word.start); if (!review) selectClip(word.id); }} className={`min-h-8 shrink-0 border px-2 text-[10px] ${word.enabled && word.placed ? 'border-border-strong text-white' : 'border-border text-text-muted opacity-45'}`}>{word.text ?? word.name}</button>; })}</div>)}</div>)}
      {lane('audio', <div className="flex h-10 items-center px-2" style={{ width }}><div className="flex h-7 w-full items-center border border-border-strong bg-bg-surface px-2 text-[10px] text-text-secondary">♫ {project.song?.title ?? project.song?.audioFileName ?? 'No audio loaded'}</div></div>)}
    </div>
  </section>;
}
