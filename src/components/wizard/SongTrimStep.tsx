import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Music, RotateCcw } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { TrimRange } from '../trim/TrimRange';
import { WizardProgress } from './WizardProgress';
import { buildLyricLinesFromTimedWords, getLyricLineAtOrNext } from '../../engine/boardLyricsMath';

export function SongTrimStep() {
  const project = useProjectStore((s) => s.project);
  const setAudioTrim = useProjectStore((s) => s.setAudioTrim);
  const setWizardStep = useProjectStore((s) => s.setWizardStep);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const pastCount = useProjectStore((s) => s.past.length);
  const futureCount = useProjectStore((s) => s.future.length);

  const song = project.song;
  const totalDur = Math.max(6, song?.duration || project.duration || 30);
  const initialStart = project.audioTrim?.start ?? song?.trimStart ?? 0;
  const initialEnd = project.audioTrim?.end ?? song?.trimEnd ?? totalDur;

  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [range, setRange] = useState<[number, number]>([initialStart, Math.min(totalDur, Math.max(initialStart + 5, initialEnd))]);
  const [playhead, setPlayhead] = useState<number | null>(null);

  useEffect(() => {
    setRange([
      project.audioTrim?.start ?? song?.trimStart ?? 0,
      Math.min(totalDur, Math.max(5, project.audioTrim?.end ?? song?.trimEnd ?? totalDur)),
    ]);
  }, [project.audioTrim?.start, project.audioTrim?.end, totalDur]);

  // Decode audio once into an AudioBuffer for TrimRange waveform + crisp selection playback
  useEffect(() => {
    const src = song?.audioSrc;
    if (!src) {
      setAudioBuffer(null);
      return;
    }
    let cancelled = false;
    fetch(src)
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        const ctx = new AudioContext();
        return ctx.decodeAudioData(buf).finally(() => void ctx.close());
      })
      .then((decoded) => {
        if (!cancelled) setAudioBuffer(decoded);
      })
      .catch(() => {
        if (!cancelled) setAudioBuffer(null);
      });
    return () => {
      cancelled = true;
    };
  }, [song?.audioSrc]);

  const rawLines = useMemo(() => {
    const rawWords = song?.rawWords ?? [];
    if (rawWords.length > 0) return buildLyricLinesFromTimedWords(rawWords, song?.timingType);
    return project.board3d?.lyricLines ?? [];
  }, [song?.rawWords, song?.timingType, project.board3d?.lyricLines]);

  const previewTime = playhead ?? range[0];
  const activeLine = useMemo(() => getLyricLineAtOrNext(rawLines, previewTime), [rawLines, previewTime]);
  const startLine = useMemo(() => getLyricLineAtOrNext(rawLines, range[0]), [rawLines, range[0]]);
  const isWordTimed = song?.timingType === 'word';

  const handleNext = () => {
    setAudioTrim({ start: range[0], end: range[1] }, true);
    setWizardStep('video-type');
  };

  return (
    <main className="flex min-h-[100dvh] flex-col bg-[var(--m3-surface-dim)] px-4 py-6 text-[var(--m3-on-surface)] sm:px-6">
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col">
        <div className="mb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setWizardStep('import')}
            className="m3-btn m3-btn-text min-h-[44px] px-3 text-xs"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={pastCount === 0}
              onClick={undo}
              className="m3-btn m3-btn-text min-h-[40px] px-3 text-xs"
            >
              Undo
            </button>
            <button
              type="button"
              disabled={futureCount === 0}
              onClick={redo}
              className="m3-btn m3-btn-text min-h-[40px] px-3 text-xs"
            >
              Redo
            </button>
          </div>
        </div>

        <WizardProgress current="trim" />

        <header className="mb-5 flex items-center gap-3">
          {song?.coverArtUrl ? (
            <img src={song.coverArtUrl} alt="" className="h-12 w-12 rounded-[12px] object-cover" />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] bg-[var(--m3-surface-container-high)]">
              <Music className="h-5 w-5 text-[var(--m3-primary)]" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-2xl font-extrabold tracking-tight">Trim song</h1>
            <p className="truncate text-sm text-[var(--m3-on-surface-variant)]">
              {song?.title || project.name} {song?.artist ? `· ${song.artist}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const full: [number, number] = [0, totalDur];
              setRange(full);
              setAudioTrim({ start: 0, end: totalDur }, true);
            }}
            className="m3-btn m3-btn-secondary min-h-[42px] px-3.5 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Full song
          </button>
        </header>

        <section className="w-full rounded-[24px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)] p-4 sm:p-5">
          <TrimRange
            audioBuffer={audioBuffer}
            duration={totalDur}
            value={range}
            minLength={5}
            step={0.05}
            onChange={setRange}
            onCommit={(committed) => {
              setRange(committed);
              setAudioTrim({ start: committed[0], end: committed[1] }, true);
            }}
            onPlayhead={setPlayhead}
            accentColor="var(--m3-primary)"
            onAccentColor="var(--m3-on-primary)"
            waveColor="#D0BCFF"
            surfaceColor="var(--m3-surface-container)"
          />
        </section>

        {/* Lyrics preview box directly below trimmer */}
        <section
          className="mt-4 rounded-[22px] border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container)] p-5"
          aria-label="Lyrics preview"
          data-testid="trim-lyrics-preview"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold uppercase tracking-wider text-[var(--m3-primary)]">
              {playhead != null ? 'Playing now' : 'Start here'}
            </span>
            {startLine && (
              <span className="truncate text-[var(--m3-on-surface-variant)]" data-testid="trim-start-lyric">
                Starts with: “{startLine.text.slice(0, 46)}”
              </span>
            )}
          </div>

          {activeLine ? (
            <div className="flex min-h-[60px] flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center font-display text-xl font-bold leading-snug sm:text-2xl">
              {activeLine.words.map((w, idx) => {
                const activeWord = isWordTimed && previewTime >= w.start && previewTime <= w.end + 0.08;
                const pastWord = isWordTimed && previewTime > w.end + 0.08;
                return (
                  <span
                    key={`${w.text}-${idx}`}
                    className={`transition-colors ${
                      activeWord
                        ? 'text-[#FACC15]'
                        : pastWord || !isWordTimed
                          ? 'text-[var(--m3-on-surface)]'
                          : 'text-[var(--m3-outline)]'
                    }`}
                  >
                    {w.text}
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-[var(--m3-on-surface-variant)]">
              No lyrics loaded for this song yet. Your trimmed audio is ready to use.
            </p>
          )}
        </section>

        <div className="mt-auto flex items-center justify-between gap-3 pt-6">
          <button
            type="button"
            onClick={() => setWizardStep('import')}
            className="m3-btn m3-btn-outlined min-h-[48px] px-5 text-sm"
          >
            Back
          </button>
          <button
            type="button"
            data-testid="trim-next-btn"
            onClick={handleNext}
            className="m3-btn m3-btn-primary min-h-[48px] px-7 text-sm font-bold"
          >
            Next <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </main>
  );
}
