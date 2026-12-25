import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Music, Sliders, Sparkles, Type } from 'lucide-react';
import { TopBar } from '../editor/TopBar';
import { ExportModal } from '../editor/ExportModal';
import { KineticLyrics3D } from './KineticLyrics3D';
import {
  KineticPropertiesPanel,
  type KineticPanelTab,
} from './KineticPropertiesPanel';
import { Kinetic3DTimeline } from './Kinetic3DTimeline';
import { useProjectStore } from '../../store/useProjectStore';
import { ASPECT_DIMENSIONS } from '../../types/project';
import {
  extractKineticWordsFromProject,
  resolveKineticConfig,
} from '../../engine/kineticLyrics3d';
import { playbackClock } from '../../engine/playbackClock';

async function decodeWaveformPeaks(src: string, bars = 320): Promise<number[]> {
  try {
    const res = await fetch(src);
    const buf = await res.arrayBuffer();
    const actx = new AudioContext();
    try {
      const decoded = await actx.decodeAudioData(buf);
      const data = decoded.getChannelData(0);
      const block = Math.max(1, Math.floor(data.length / bars));
      const peaks: number[] = [];
      let max = 0.001;
      for (let i = 0; i < bars; i++) {
        let sum = 0;
        const start = i * block;
        const end = Math.min(data.length, start + block);
        for (let j = start; j < end; j += Math.max(1, Math.floor(block / 64))) {
          const v = Math.abs(data[j]);
          if (v > sum) sum = v;
        }
        if (sum > max) max = sum;
        peaks.push(sum);
      }
      return peaks.map((p) => p / max);
    } finally {
      await actx.close();
    }
  } catch {
    return [];
  }
}

export function BoardWorkspace() {
  const project = useProjectStore((s) => s.project);
  const setAspect = useProjectStore((s) => s.setAspect);
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const updateKineticConfig = useProjectStore((s) => s.updateKineticConfig);
  const resetKineticConfig = useProjectStore((s) => s.resetKineticConfig);
  const updateKineticWordOverride = useProjectStore((s) => s.updateKineticWordOverride);
  const resetAllKineticWordOverrides = useProjectStore((s) => s.resetAllKineticWordOverrides);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);

  const audioRef = useRef<HTMLAudioElement>(null);
  const stageHostRef = useRef<HTMLDivElement>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeTab, setActiveTab] = useState<KineticPanelTab>('all');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [selectedWordKey, setSelectedWordKey] = useState<string | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 360, h: 640 });

  const { words, isDemo } = useMemo(
    () => extractKineticWordsFromProject(project),
    [project.tracks, project.board3d?.lyricLines, project.song?.rawWords, project.audioTrim],
  );

  const config = useMemo(
    () => resolveKineticConfig(project.board3d?.kineticConfig),
    [project.board3d?.kineticConfig],
  );

  const overrides = project.board3d?.kineticWordOverrides ?? {};

  const trimStart = project.audioTrim?.start ?? project.song?.trimStart ?? 0;
  const trimEnd = project.audioTrim?.end ?? project.song?.trimEnd ?? null;
  const duration = Math.max(
    1,
    trimEnd != null && trimEnd > trimStart
      ? trimEnd - trimStart
      : project.duration || (words.length ? Math.max(12, words.length * 1.1) : 15),
  );

  // Decode waveform peaks for the audio lane when song source changes
  useEffect(() => {
    let alive = true;
    const src = project.song?.audioSrc;
    if (!src) {
      setWaveformPeaks([]);
      return undefined;
    }
    void decodeWaveformPeaks(src).then((peaks) => {
      if (alive) setWaveformPeaks(peaks);
    });
    return () => {
      alive = false;
    };
  }, [project.song?.audioSrc]);

  // Sync audio element to playbackClock
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const audioSrc = project.song?.audioSrc || '';
    if (el.src !== audioSrc) {
      el.src = audioSrc;
      el.load();
    }
    playbackClock.attachAudio(audioSrc ? el : null, trimStart, trimEnd);
    playbackClock.setFallbackDuration(duration);
  }, [project.song?.audioSrc, trimStart, trimEnd, duration]);

  // Subscribe to playbackClock
  useEffect(() => {
    const unsub = playbackClock.subscribe((t, snap) => {
      setCurrentTime(t);
      setIsPlaying(snap.playing);
    });
    setCurrentTime(playbackClock.getTime());
    setIsPlaying(playbackClock.isPlaying());
    return () => {
      unsub();
    };
  }, []);

  // Measure preview host area to fit exact aspect ratio cleanly without cropping/overflow
  useEffect(() => {
    const host = stageHostRef.current;
    if (!host) return undefined;
    const dims = ASPECT_DIMENSIONS[project.aspect] || ASPECT_DIMENSIONS['9:16'];
    const targetRatio = dims.width / dims.height;
    const calc = () => {
      const padX = host.clientWidth >= 640 ? 28 : 14;
      const padY = host.clientHeight >= 400 ? 20 : 12;
      const availW = Math.max(120, host.clientWidth - padX * 2);
      const availH = Math.max(120, host.clientHeight - padY * 2);
      let w = availW;
      let h = w / targetRatio;
      if (h > availH) {
        h = availH;
        w = h * targetRatio;
      }
      setStageBox({ w: Math.round(w), h: Math.round(h) });
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(host);
    return () => ro.disconnect();
  }, [project.aspect]);

  const handleTogglePlay = useCallback(() => {
    if (playbackClock.isPlaying()) playbackClock.pause();
    else playbackClock.play();
  }, []);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(duration, timeSec));
      playbackClock.seek(clamped);
      setCurrentTime(clamped);
    },
    [duration],
  );

  const handleRestart = useCallback(() => {
    playbackClock.seek(0);
    setCurrentTime(0);
    if (!playbackClock.isPlaying()) playbackClock.play();
  }, []);

  const handleSelectWord = useCallback(
    (wordKey: string, shouldSeek = false) => {
      setSelectedWordKey(wordKey);
      setActiveTab('word');
      if (window.innerWidth < 960) setMobileSheetOpen(true);
      if (shouldSeek) {
        const idx = words.findIndex((w) => w.key === wordKey);
        if (idx >= 0) {
          const w = words[idx];
          if (w.timeMs != null) {
            handleSeek(w.timeMs / 1000);
          } else {
            const slot = Math.max(0.45, duration / Math.max(1, words.length));
            handleSeek(idx * slot);
          }
        }
      }
    },
    [words, duration, handleSeek],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, undo, redo]);

  const openMobileTab = (tab: KineticPanelTab) => {
    if (mobileSheetOpen && activeTab === tab) {
      setMobileSheetOpen(false);
    } else {
      setActiveTab(tab);
      setMobileSheetOpen(true);
    }
  };

  return (
    <div className="k3d-shell" data-testid="kinetic-3d-editor">
      <audio ref={audioRef} className="hidden" preload="auto" />

      {/* Shared studio TopBar (Back, Project name, Undo/Redo, Export, ... menu) */}
      <TopBar
        boardMode
        extraMenuItems={(closeMenu) => (
          <button
            type="button"
            className="m3-menu-item flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-[var(--m3-surface-container-high)]"
            onClick={() => {
              closeMenu();
              setShowImportModal(true);
            }}
          >
            <Music className="h-3.5 w-3.5" />
            <span>Change song & lyrics</span>
          </button>
        )}
      />

      {/* Main Editor Workspace: Preview Stage + Right Properties Panel */}
      <div className="k3d-main">
        <div className="k3d-stage-host" ref={stageHostRef}>
          <div
            className="k3d-stage-frame"
            style={{ width: `${stageBox.w}px`, height: `${stageBox.h}px` }}
          >
            <KineticLyrics3D
              words={words}
              currentTime={currentTime}
              isPlaying={isPlaying}
              config={config}
              overrides={overrides}
              selectedWordKey={selectedWordKey}
              onSelectWord={(key) => handleSelectWord(key, true)}
            />
          </div>
          {isDemo && (
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="k3d-demo-pill"
              data-testid="kinetic3d-song-btn"
            >
              <Music className="h-3 w-3" />
              <span>Sample lyrics · Add song</span>
            </button>
          )}
        </div>

        {/* Desktop docked Properties Panel */}
        <div className="k3d-props-desktop">
          <KineticPropertiesPanel
            activeTab={activeTab}
            onTabChange={setActiveTab}
            config={config}
            onUpdateConfig={updateKineticConfig}
            onResetConfig={resetKineticConfig}
            words={words}
            overrides={overrides}
            selectedWordKey={selectedWordKey}
            onSelectWord={handleSelectWord}
            onUpdateWordOverride={updateKineticWordOverride}
            onResetAllOverrides={resetAllKineticWordOverrides}
            aspect={project.aspect}
            onSetAspect={setAspect}
            onOpenSongModal={() => setShowImportModal(true)}
          />
        </div>
      </div>

      {/* Mobile quick inspector tab strip (3 clean tabs) */}
      <div className="k3d-mobile-bar" role="toolbar" aria-label="Editor properties">
        {(
          [
            { id: 'all', label: 'All Text', icon: <Sliders className="h-3.5 w-3.5" /> },
            { id: 'word', label: 'This Word', icon: <Type className="h-3.5 w-3.5" /> },
            { id: 'scene', label: 'Scene', icon: <Sparkles className="h-3.5 w-3.5" /> },
          ] as Array<{ id: KineticPanelTab; label: string; icon: React.ReactNode }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`k3d-mobile-tab-${item.id}`}
            className={`k3d-mobile-bar-btn ${mobileSheetOpen && activeTab === item.id ? 'is-active' : ''}`}
            onClick={() => openMobileTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* Bottom 2-Lane Timeline: Lyrics & Audio */}
      <Kinetic3DTimeline
        duration={duration}
        currentTime={currentTime}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        onSeek={handleSeek}
        onRestart={handleRestart}
        onOpenSongModal={() => setShowImportModal(true)}
        words={words}
        overrides={overrides}
        selectedWordKey={selectedWordKey}
        onSelectWord={handleSelectWord}
        waveformPeaks={waveformPeaks}
        hasAudio={Boolean(project.song?.audioSrc)}
      />

      {/* Mobile slide-up Properties Sheet */}
      {mobileSheetOpen && (
        <div className="k3d-mobile-sheet-backdrop" onClick={() => setMobileSheetOpen(false)}>
          <div className="k3d-mobile-sheet" onClick={(e) => e.stopPropagation()}>
            <KineticPropertiesPanel
              activeTab={activeTab}
              onTabChange={setActiveTab}
              config={config}
              onUpdateConfig={updateKineticConfig}
              onResetConfig={resetKineticConfig}
              words={words}
              overrides={overrides}
              selectedWordKey={selectedWordKey}
              onSelectWord={handleSelectWord}
              onUpdateWordOverride={updateKineticWordOverride}
              onResetAllOverrides={resetAllKineticWordOverrides}
              aspect={project.aspect}
              onSetAspect={setAspect}
              onOpenSongModal={() => {
                setMobileSheetOpen(false);
                setShowImportModal(true);
              }}
              onCloseMobile={() => setMobileSheetOpen(false)}
            />
          </div>
        </div>
      )}

      {/* MP4 / WebM Export dialog */}
      <ExportModal />
    </div>
  );
}
