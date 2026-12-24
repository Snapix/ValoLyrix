import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Edit3,
  FileAudio,
  FileText,
  Hand,
  Loader2,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { WizardProgress } from '../wizard/WizardProgress';
import { useProjectStore } from '../../store/useProjectStore';
import {
  buildImportSummary,
  parseLrc,
  searchYtMusic,
  type ImportSummary,
  type YtSearchSong,
} from '../../engine/lyricImport';
import {
  fetchLyricsUnified,
  parseSongFromFilename,
  readAudioMetadataInBrowser,
} from '../../engine/audioMetadata';
import { sanitizeLyricText } from '../../engine/lyricText';
import { decodeAudioWaveform } from '../../engine/waveform';
import { saveAssetBlob } from '../../engine/storage';
import type { SongMeta, TimedWord } from '../../types/project';

type TabMode = 'upload' | 'paste' | 'search';
type ModalStep = 'import' | 'sync' | 'edit';
type FetchState =
  | { status: 'idle' }
  | { status: 'fetching' }
  | { status: 'word-fetched'; source: string }
  | { status: 'line-only'; source: string }
  | { status: 'failed'; reason: string };

function formatTime(seconds: number) {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenth = Math.floor((safe % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenth}`;
}

interface EditableLine {
  id: string;
  text: string;
  start: number;
  end: number;
}

function wordsToLines(words: TimedWord[]): EditableLine[] {
  const map = new Map<string, EditableLine>();
  for (const word of words) {
    const clean = sanitizeLyricText(word.text);
    if (!clean) continue;
    const existing = map.get(word.lineId);
    if (existing) {
      existing.start = Math.min(existing.start, word.start);
      existing.end = Math.max(existing.end, word.end);
      existing.text = `${existing.text} ${clean}`.trim();
    } else {
      map.set(word.lineId, { id: word.lineId, text: clean, start: word.start, end: word.end });
    }
  }
  return [...map.values()].sort((a, b) => a.start - b.start);
}

function linesToWords(lines: EditableLine[]): TimedWord[] {
  const words: TimedWord[] = [];
  for (const line of lines) {
    const cleanLine = sanitizeLyricText(line.text);
    if (!cleanLine) continue;
    const tokens = cleanLine.split(/\s+/u).filter(Boolean);
    const dur = Math.max(0.25, line.end - line.start);
    const step = dur / Math.max(1, tokens.length);
    tokens.forEach((tok, idx) => {
      words.push({
        text: tok,
        start: Number((line.start + idx * step).toFixed(3)),
        end: Number((line.start + (idx + 1) * step).toFixed(3)),
        lineId: line.id,
      });
    });
  }
  return words;
}

function WaveformBar({ peaks }: { peaks?: number[] }) {
  if (!peaks || !peaks.length) return null;
  const shown = peaks.slice(0, 96);
  return (
    <div
      className="flex h-10 w-full items-center gap-[2px] rounded-[10px] bg-[var(--m3-surface-container-low)] px-2"
      aria-label="Audio waveform preview"
    >
      {shown.map((p, idx) => (
        <span
          key={idx}
          className="flex-1 rounded-full bg-[var(--m3-primary)] opacity-80"
          style={{ height: `${Math.max(14, Math.round(p * 100))}%` }}
        />
      ))}
    </div>
  );
}

export function ImportModal() {
  const open = useProjectStore((s) => s.showImportModal);
  const isEditorOpen = useProjectStore((s) => s.isEditorOpen);
  const project = useProjectStore((s) => s.project);
  const projectId = project.id;
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const applyImportedSong = useProjectStore((s) => s.applyImportedSong);

  const [tab, setTab] = useState<TabMode>('upload');
  const [step, setStep] = useState<ModalStep>('import');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [songMeta, setSongMeta] = useState<SongMeta>({ title: '', artist: '', album: '', duration: 0 });
  const [pastedText, setPastedText] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<YtSearchSong[]>([]);
  const [selectedYtSong, setSelectedYtSong] = useState<YtSearchSong | null>(null);

  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [noLyricsPromptOpen, setNoLyricsPromptOpen] = useState(false);
  const [fetchState, setFetchState] = useState<FetchState>({ status: 'idle' });
  const [triedSources, setTriedSources] = useState<string[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);

  // Tap-to-sync state
  const [syncLines, setSyncLines] = useState<string[]>([]);
  const [syncMarks, setSyncMarks] = useState<number[]>([]);
  const [syncPlaying, setSyncPlaying] = useState(false);
  const syncAudioRef = useRef<HTMLAudioElement | null>(null);

  // Inline line & timing editor state
  const [editableLines, setEditableLines] = useState<EditableLine[]>([]);
  const abortFetchRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortFetchRef.current?.abort();
      syncAudioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setStep('import');
    setError(null);
    if (project.song) {
      setSongMeta({
        ...project.song,
        album: project.song.album || '',
      });
      const savedWords =
        project.song.rawWords && project.song.rawWords.length > 0
          ? project.song.rawWords
          : project.tracks
              .filter((track) => track.type === 'text')
              .flatMap((track) => track.clips)
              .filter((clip) => clip.text)
              .map((clip) => ({
                text: sanitizeLyricText(clip.text || ''),
                start: clip.start,
                end: clip.start + clip.duration,
                lineId: clip.lineId || clip.id,
              }));
      if (savedWords.length) {
        const normalizedTiming: 'word' | 'line' | 'plain' =
          project.song.timingType === 'word' || project.song.timingType === 'line'
            ? project.song.timingType
            : 'plain';
        setSummary(
          buildImportSummary(
            savedWords,
            normalizedTiming,
            project.song.lyricsSource || 'Saved project',
            project.song.duration,
          ),
        );
        setNoLyricsPromptOpen(false);
        setFetchState({ status: 'idle' });
      }
    } else {
      setSongMeta({ title: '', artist: '', album: '', duration: 0 });
      setSummary(null);
      setNoLyricsPromptOpen(false);
      setFetchState({ status: 'idle' });
      setTriedSources([]);
      setLookupMessage(null);
    }
  }, [open, project.id]);

  const lyricLines = useMemo(() => wordsToLines(summary?.words || []), [summary]);

  const handleCancelFetch = () => {
    abortFetchRef.current?.abort();
    abortFetchRef.current = null;
    setFetchState({ status: 'idle' });
  };

  const handleFetchOnlineLyrics = async (opts?: { skipSources?: string[]; titleOverride?: string; artistOverride?: string; durationOverride?: number }) => {
    const title = (opts?.titleOverride ?? songMeta.title).trim();
    const artist = (opts?.artistOverride ?? songMeta.artist).trim();
    const album = (songMeta.album ?? '').trim();
    const duration = opts?.durationOverride ?? songMeta.duration;

    if (!title) {
      setError('Enter the song title before fetching lyrics.');
      return;
    }

    abortFetchRef.current?.abort();
    const controller = new AbortController();
    abortFetchRef.current = controller;

    setNoLyricsPromptOpen(false);
    setError(null);
    setLookupMessage(null);
    setFetchState({ status: 'fetching' });

    const skip = opts?.skipSources ?? [];
    try {
      const result = await fetchLyricsUnified({
        title,
        artist,
        album,
        duration,
        skipSources: skip,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const built = buildImportSummary(result.words, result.timingType, result.source, duration);
      setSummary(built);
      setTriedSources((prev) => (prev.includes(result.source) ? prev : [...prev, result.source]));

      if (result.wordTimed) {
        setFetchState({ status: 'word-fetched', source: result.source });
      } else {
        setFetchState({ status: 'line-only', source: result.source });
      }
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === 'AbortError') {
        setFetchState({ status: 'idle' });
        return;
      }
      const reason = String(err?.reason || err?.message || 'network error');
      setFetchState({ status: 'failed', reason });
    } finally {
      if (abortFetchRef.current === controller) {
        abortFetchRef.current = null;
      }
    }
  };

  const handleAudioUpload = async (file: File) => {
    setError(null);
    setLoading(true);
    setNoLyricsPromptOpen(false);
    setFetchState({ status: 'idle' });
    setTriedSources([]);
    setLookupMessage(null);

    try {
      const audioKey = `audio-${projectId}`;
      const audioUrl = URL.createObjectURL(file);
      await saveAssetBlob(audioKey, file).catch(() => {});

      const parsed = await readAudioMetadataInBrowser(file);
      let duration = parsed.duration;
      if (!duration || !Number.isFinite(duration)) {
        duration = await new Promise<number>((resolve) => {
          const el = new Audio(audioUrl);
          el.onloadedmetadata = () => resolve(Number.isFinite(el.duration) ? el.duration : 0);
          el.onerror = () => resolve(0);
        });
      }

      let waveformPeaks: number[] | undefined;
      try {
        const wf = await decodeAudioWaveform(file, 72);
        waveformPeaks = wf.peaks;
        if (!duration && wf.duration) duration = wf.duration;
      } catch {
        // Optional waveform preview
      }

      const fromName = parseSongFromFilename(file.name);
      const resolvedMeta: SongMeta = {
        title: parsed.title || fromName.title,
        artist: parsed.artist || fromName.artist,
        album: parsed.album || '',
        duration,
        coverArtUrl: parsed.coverArtUrl,
        audioSrc: audioUrl,
        audioAssetKey: audioKey,
        audioFileName: file.name,
        waveformPeaks,
      };
      setAudioFile(file);
      setSongMeta(resolvedMeta);

      if (parsed.hasEmbeddedLyrics && parsed.words.length > 0) {
        setSummary(buildImportSummary(parsed.words, parsed.timingType, parsed.source || 'Embedded tags', duration));
        setLookupMessage(`Found lyrics inside this file (${parsed.source}).`);
        setNoLyricsPromptOpen(false);
      } else {
        setSummary(null);
        // Never auto-fetch online. Ask the user first.
        setNoLyricsPromptOpen(true);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not read that audio file.');
    } finally {
      setLoading(false);
    }
  };

  const handleLrcUpload = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const text = await file.text();
      const parsed = parseLrc(text, songMeta.duration || 180);
      if (!parsed.words.length) {
        throw new Error('The uploaded file had no readable lyrics.');
      }
      setSummary(buildImportSummary(parsed.words, parsed.timingType, `LRC (${file.name})`, songMeta.duration));
      setNoLyricsPromptOpen(false);
      setFetchState({ status: 'idle' });
      setLookupMessage(`Loaded lyrics from ${file.name}.`);
    } catch (err: any) {
      setError(err?.message || 'Could not read that .lrc file.');
    } finally {
      setLoading(false);
    }
  };

  const handleMultiFileDrop = async (files: FileList | File[]) => {
    const list = Array.from(files);
    const audio = list.find((f) => f.type.startsWith('audio/') || /\.(mp3|flac|m4a|wav|ogg|aac)$/i.test(f.name));
    const lrc = list.find((f) => /\.(lrc|txt)$/i.test(f.name));
    if (audio) await handleAudioUpload(audio);
    if (lrc) await handleLrcUpload(lrc);
  };

  const handleApplyPasted = (goToTapSync: boolean) => {
    const rawLines = pastedText
      .split(/\r?\n/u)
      .map((l) => sanitizeLyricText(l))
      .filter(Boolean);
    if (!rawLines.length) {
      setError('Paste at least one line of lyrics first.');
      return;
    }
    setError(null);
    setNoLyricsPromptOpen(false);
    if (goToTapSync) {
      setSyncLines(rawLines);
      setSyncMarks([]);
      setStep('sync');
      return;
    }
    const totalDur = Math.max(rawLines.length * 2.5, songMeta.duration || rawLines.length * 3);
    const stepSec = totalDur / rawLines.length;
    const autoLines: EditableLine[] = rawLines.map((text, idx) => ({
      id: `line-${idx + 1}`,
      text,
      start: Number((idx * stepSec).toFixed(2)),
      end: Number(((idx + 1) * stepSec).toFixed(2)),
    }));
    const words = linesToWords(autoLines);
    setSummary(buildImportSummary(words, 'plain', 'Pasted text', songMeta.duration || totalDur));
    setLookupMessage('Pasted lyrics added with even timing. You can adjust timing or tap to sync.');
  };

  const handleTapLine = () => {
    if (syncMarks.length >= syncLines.length) return;
    const currentTime = syncAudioRef.current ? syncAudioRef.current.currentTime : syncMarks.length * 2.5;
    setSyncMarks((prev) => [...prev, Number(Math.max(0, currentTime).toFixed(2))]);
  };

  const handleUndoTap = () => {
    setSyncMarks((prev) => {
      if (!prev.length) return prev;
      const next = prev.slice(0, -1);
      if (syncAudioRef.current && next.length > 0) {
        syncAudioRef.current.currentTime = Math.max(0, next[next.length - 1] - 0.5);
      }
      return next;
    });
  };

  const handleFinishSync = () => {
    syncAudioRef.current?.pause();
    setSyncPlaying(false);
    const fallbackEnd = Math.max(songMeta.duration || 0, (syncMarks[syncMarks.length - 1] ?? 0) + 4);
    const built: EditableLine[] = syncLines.map((text, idx) => {
      const start = syncMarks[idx] ?? (idx > 0 ? (syncMarks[idx - 1] ?? 0) + idx * 2 : 0);
      const nextStart = syncMarks[idx + 1];
      const end =
        nextStart != null && nextStart > start + 0.15
          ? nextStart
          : idx === syncLines.length - 1
            ? Math.max(start + 2, fallbackEnd)
            : start + 2.5;
      return { id: `line-${idx + 1}`, text, start, end };
    });
    const words = linesToWords(built);
    setSummary(buildImportSummary(words, 'line', 'Tap to sync', songMeta.duration || fallbackEnd));
    setEditableLines(built);
    setFetchState({ status: 'idle' });
    setStep('edit');
  };

  const openLineEditor = () => {
    setEditableLines(lyricLines.length ? lyricLines.map((l) => ({ ...l })) : []);
    setStep('edit');
  };

  const saveEditedLines = () => {
    const cleaned = editableLines
      .map((l) => ({ ...l, text: sanitizeLyricText(l.text) }))
      .filter((l) => l.text.length > 0)
      .sort((a, b) => a.start - b.start)
      .map((l, idx, arr) => ({
        ...l,
        end: Math.max(l.start + 0.3, arr[idx + 1]?.start ?? l.end),
      }));
    const words = linesToWords(cleaned);
    setSummary(
      buildImportSummary(
        words,
        summary?.timingType === 'word' ? 'word' : 'line',
        summary?.source || 'Edited',
        songMeta.duration,
      ),
    );
    setStep('import');
  };

  const handleYtSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const results = await searchYtMusic(searchQuery);
      setSearchResults(results);
    } catch (err: any) {
      setError(err?.message || 'Song search failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectYtSong = (song: YtSearchSong) => {
    setSelectedYtSong(song);
    const thumb = song.thumbnails[song.thumbnails.length - 1]?.url;
    const artistNames = song.artists.map((a) => a.name).join(', ') || '';
    const nextMeta = {
      ...songMeta,
      title: song.name,
      artist: artistNames,
      duration: songMeta.duration || Number(song.duration) || 180,
      coverArtUrl: thumb || songMeta.coverArtUrl,
    };
    setSongMeta(nextMeta);
    setNoLyricsPromptOpen(false);
    void handleFetchOnlineLyrics({
      titleOverride: nextMeta.title,
      artistOverride: nextMeta.artist,
      durationOverride: nextMeta.duration,
    });
  };

  const handleContinue = () => {
    const words = summary?.words || [];
    const totalDur = songMeta.duration || Math.max(15, summary?.maxLyricTime || 30);
    const finalMeta: SongMeta = {
      ...songMeta,
      title: songMeta.title || audioFile?.name.replace(/\.[^.]+$/, '') || 'My Lyric Video',
      artist: songMeta.artist || 'Unknown Artist',
      album: songMeta.album || '',
      duration: totalDur,
      trimStart: 0,
      trimEnd: totalDur,
      rawWords: words,
      lyricsSource: summary?.source || 'Manual',
      timingType: summary?.timingType || 'plain',
    };
    applyImportedSong(finalMeta, words);
  };

  const timingLabel =
    summary?.timingType === 'word'
      ? 'Word-timed'
      : summary?.timingType === 'line'
        ? 'Line-timed only'
        : 'Untimed text';

  return (
    <Modal
      open={open}
      onClose={() => {
        handleCancelFetch();
        syncAudioRef.current?.pause();
        setShowImportModal(false);
      }}
      title={
        step === 'sync'
          ? 'Tap to sync lyrics'
          : step === 'edit'
            ? 'Edit lines & timing'
            : 'Music & Lyrics'
      }
      subtitle={
        step === 'sync'
          ? 'Play the song and tap once as each line begins.'
          : step === 'edit'
            ? 'Fix any lyric text or adjust start times.'
            : 'Import your song, then check or fetch lyrics.'
      }
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          {step === 'sync' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  syncAudioRef.current?.pause();
                  setSyncPlaying(false);
                  setStep('import');
                }}
                className="m3-btn m3-btn-text min-h-[44px] px-4 text-xs"
              >
                Back
              </button>
              <button type="button" onClick={handleFinishSync} className="m3-btn m3-btn-primary min-h-[44px] px-5 text-xs">
                Apply Timing
              </button>
            </>
          ) : step === 'edit' ? (
            <>
              <button type="button" onClick={() => setStep('import')} className="m3-btn m3-btn-text min-h-[44px] px-4 text-xs">
                Cancel
              </button>
              <button type="button" onClick={saveEditedLines} className="m3-btn m3-btn-primary min-h-[44px] px-5 text-xs">
                Save Lines
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  handleCancelFetch();
                  setShowImportModal(false);
                }}
                className="m3-btn m3-btn-text min-h-[44px] px-4 text-xs"
              >
                {isEditorOpen ? 'Close' : 'Skip'}
              </button>
              <button
                type="button"
                data-testid="import-continue-btn"
                onClick={handleContinue}
                disabled={!audioFile && !summary && !selectedYtSong && !songMeta.audioSrc}
                className="m3-btn m3-btn-primary min-h-[44px] px-6 text-xs font-bold"
              >
                Next
              </button>
            </>
          )}
        </div>
      }
    >
      <div
        className="flex flex-col gap-4"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer?.files?.length) void handleMultiFileDrop(e.dataTransfer.files);
        }}
      >
        {!isEditorOpen && step === 'import' && <WizardProgress current="import" />}

        {step === 'sync' && (
          <div className="flex flex-col gap-3">
            <audio
              ref={syncAudioRef}
              src={songMeta.audioSrc}
              preload="auto"
              onEnded={() => setSyncPlaying(false)}
            />
            {songMeta.waveformPeaks && <WaveformBar peaks={songMeta.waveformPeaks} />}

            <div className="flex items-center justify-between gap-2 rounded-[16px] bg-[var(--m3-surface-container)] p-3">
              <button
                type="button"
                disabled={!songMeta.audioSrc}
                onClick={() => {
                  const el = syncAudioRef.current;
                  if (!el) return;
                  if (syncPlaying) {
                    el.pause();
                    setSyncPlaying(false);
                  } else {
                    void el.play().then(() => setSyncPlaying(true)).catch(() => {});
                  }
                }}
                className="m3-btn m3-btn-tonal min-h-[44px] px-4 text-xs"
              >
                {syncPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {syncPlaying ? 'Pause' : 'Play'}
              </button>
              <span className="tabular-nums text-xs text-[var(--m3-on-surface-variant)]">
                {syncMarks.length} / {syncLines.length} lines synced
              </span>
              <button
                type="button"
                disabled={!syncMarks.length}
                onClick={handleUndoTap}
                className="m3-btn m3-btn-text min-h-[44px] px-3 text-xs"
              >
                <Undo2 className="h-4 w-4" /> Undo
              </button>
            </div>

            <div className="rounded-[18px] bg-[var(--m3-surface-container)] p-4 text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--m3-primary)]">
                {syncMarks.length < syncLines.length ? 'Next line' : 'All lines synced'}
              </div>
              <div className="mt-2 font-display text-lg font-bold text-[var(--m3-on-surface)]">
                {syncLines[syncMarks.length] || 'Press Apply Timing to continue'}
              </div>
            </div>

            <button
              type="button"
              data-testid="tap-sync-btn"
              disabled={syncMarks.length >= syncLines.length}
              onClick={handleTapLine}
              className="m3-btn m3-btn-primary h-14 w-full text-sm font-bold"
            >
              <Hand className="h-5 w-5" /> Tap when line starts
            </button>
          </div>
        )}

        {step === 'edit' && (
          <div className="flex max-h-[55dvh] flex-col gap-2 overflow-y-auto pr-1">
            {editableLines.map((line, idx) => (
              <div key={line.id} className="flex items-center gap-2 rounded-[14px] bg-[var(--m3-surface-container)] p-2">
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={line.start}
                  aria-label={`Line ${idx + 1} start seconds`}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setEditableLines((prev) => prev.map((item) => (item.id === line.id ? { ...item, start: val } : item)));
                  }}
                  className="m3-input min-h-[40px] w-20 px-2 text-center text-xs tabular-nums"
                />
                <input
                  type="text"
                  value={line.text}
                  aria-label={`Line ${idx + 1} text`}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditableLines((prev) => prev.map((item) => (item.id === line.id ? { ...item, text: val } : item)));
                  }}
                  className="m3-input min-h-[40px] min-w-0 flex-1 px-3 text-sm"
                />
              </div>
            ))}
          </div>
        )}

        {step === 'import' && (
          <>
            <div className="grid grid-cols-3 gap-1.5 rounded-full bg-[var(--m3-surface-container)] p-1">
              {(
                [
                  { id: 'upload', label: 'Files', icon: <Upload className="h-3.5 w-3.5" /> },
                  { id: 'paste', label: 'Paste', icon: <ClipboardPaste className="h-3.5 w-3.5" /> },
                  { id: 'search', label: 'Search', icon: <Search className="h-3.5 w-3.5" /> },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`import-tab-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={`m3-chip min-h-[38px] text-xs ${tab === t.id ? 'is-active' : 'bg-transparent'}`}
                >
                  {t.icon} {t.label}
                </button>
              ))}
            </div>

            {tab === 'upload' && (
              <div
                className={`grid grid-cols-1 gap-3 rounded-[20px] sm:grid-cols-2 ${
                  isDragOver ? 'ring-2 ring-[var(--m3-primary)]' : ''
                }`}
              >
                <label className="m3-card m3-card-interactive flex cursor-pointer flex-col items-center justify-center gap-2 border border-dashed border-[var(--m3-outline)] p-5 text-center">
                  <FileAudio className="h-6 w-6 text-[var(--m3-primary)]" />
                  <span className="max-w-full truncate text-xs font-semibold text-[var(--m3-on-surface)]">
                    {audioFile ? audioFile.name : songMeta.audioFileName || 'Choose audio file'}
                  </span>
                  <span className="text-[11px] text-[var(--m3-on-surface-variant)]">MP3, FLAC, M4A, WAV, OGG</span>
                  <input
                    type="file"
                    accept="audio/*,.flac,.mp3,.m4a,.wav,.ogg"
                    data-testid="audio-file-input"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAudioUpload(f);
                    }}
                  />
                </label>

                <label className="m3-card m3-card-interactive flex cursor-pointer flex-col items-center justify-center gap-2 border border-dashed border-[var(--m3-outline)] p-5 text-center">
                  <FileText className="h-6 w-6 text-[var(--m3-secondary)]" />
                  <span className="text-xs font-semibold text-[var(--m3-on-surface)]">Optional .LRC file</span>
                  <span className="text-[11px] text-[var(--m3-on-surface-variant)]">Drop audio + .lrc together</span>
                  <input
                    type="file"
                    accept=".lrc,.txt,text/plain"
                    data-testid="lrc-file-input"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleLrcUpload(f);
                    }}
                  />
                </label>
              </div>
            )}

            {tab === 'paste' && (
              <div className="flex flex-col gap-3">
                <textarea
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="Paste one lyric line per row..."
                  rows={5}
                  data-testid="paste-lyrics-textarea"
                  className="m3-input min-h-[120px] py-3 leading-relaxed"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="start-tap-sync-btn"
                    onClick={() => handleApplyPasted(true)}
                    className="m3-btn m3-btn-primary min-h-[44px] flex-1 text-xs"
                  >
                    <Hand className="h-4 w-4" /> Tap to sync
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPasted(false)}
                    className="m3-btn m3-btn-tonal min-h-[44px] flex-1 text-xs"
                  >
                    Auto-space lines
                  </button>
                </div>
              </div>
            )}

            {tab === 'search' && (
              <div className="flex flex-col gap-2.5">
                <form onSubmit={handleYtSearch} className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search song name or artist..."
                    className="m3-input min-w-0 flex-1"
                  />
                  <button type="submit" disabled={loading} className="m3-btn m3-btn-primary min-h-[44px] px-4 text-xs">
                    Search
                  </button>
                </form>
                <p className="text-[11px] text-[var(--m3-on-surface-variant)]">
                  Finds lyric timing only. Upload your local audio file for playback and export.
                </p>

                {searchResults.length > 0 && (
                  <div className="max-h-44 divide-y divide-[var(--m3-outline-variant)] overflow-y-auto rounded-[16px] bg-[var(--m3-surface-container)]">
                    {searchResults.map((song) => {
                      const active = selectedYtSong?.videoId === song.videoId;
                      return (
                        <button
                          key={song.videoId}
                          type="button"
                          onClick={() => handleSelectYtSong(song)}
                          className={`flex w-full items-center gap-3 border-0 px-3 py-2.5 text-left transition-colors ${
                            active ? 'bg-[var(--m3-secondary-container)]' : 'bg-transparent hover:bg-[var(--m3-surface-container-high)]'
                          }`}
                        >
                          {song.thumbnails[0]?.url ? (
                            <img src={song.thumbnails[0].url} alt="" className="h-9 w-9 shrink-0 rounded-[8px] object-cover" />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--m3-surface-container-highest)]">
                              <Music className="h-4 w-4 text-[var(--m3-outline)]" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold">{song.name}</div>
                            <div className="truncate text-[11px] text-[var(--m3-on-surface-variant)]">
                              {song.artists.map((a) => a.name).join(', ')}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {loading && (
              <div className="flex items-center gap-2 rounded-[14px] bg-[var(--m3-surface-container)] px-3 py-2.5 text-xs text-[var(--m3-on-surface-variant)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--m3-primary)]" />
                <span>Reading file details…</span>
              </div>
            )}

            {songMeta.waveformPeaks && (
              <div className="flex flex-col gap-1.5 rounded-[16px] bg-[var(--m3-surface-container)] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-semibold">{songMeta.title || songMeta.audioFileName}</span>
                  <span className="tabular-nums text-[var(--m3-on-surface-variant)]">{formatTime(songMeta.duration)}</span>
                </div>
                <WaveformBar peaks={songMeta.waveformPeaks} />
              </div>
            )}

            {/* Editable song tags + single Fetch lyrics button */}
            {tab !== 'paste' && (
              <div className="flex flex-col gap-2.5 rounded-[16px] bg-[var(--m3-surface-container)] p-3.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={songMeta.title}
                    onChange={(e) => setSongMeta((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="Song title"
                    aria-label="Song title"
                    data-testid="import-title-input"
                    className="m3-input min-h-[42px] text-xs"
                  />
                  <input
                    type="text"
                    value={songMeta.artist}
                    onChange={(e) => setSongMeta((prev) => ({ ...prev, artist: e.target.value }))}
                    placeholder="Artist"
                    aria-label="Song artist"
                    data-testid="import-artist-input"
                    className="m3-input min-h-[42px] text-xs"
                  />
                  <input
                    type="text"
                    value={songMeta.album || ''}
                    onChange={(e) => setSongMeta((prev) => ({ ...prev, album: e.target.value }))}
                    placeholder="Album (optional)"
                    aria-label="Album"
                    className="m3-input min-h-[42px] text-xs"
                  />
                </div>

                {/* Single Fetch lyrics button with 4 clear states */}
                {fetchState.status === 'fetching' ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled
                      data-testid="fetch-lyrics-btn"
                      className="m3-btn m3-btn-tonal min-h-[46px] flex-1 text-xs font-bold"
                    >
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Fetching…</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelFetch}
                      className="m3-btn m3-btn-outlined min-h-[46px] px-4 text-xs"
                    >
                      <X className="h-4 w-4" /> Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="fetch-lyrics-btn"
                    disabled={!songMeta.title.trim()}
                    onClick={() => void handleFetchOnlineLyrics()}
                    className={`m3-btn min-h-[46px] w-full text-xs font-bold ${
                      fetchState.status === 'word-fetched'
                        ? 'border border-emerald-500/60 bg-emerald-600 text-white'
                        : fetchState.status === 'failed'
                          ? 'm3-btn-outlined border-[var(--m3-error)] text-[var(--m3-error)]'
                          : 'm3-btn-tonal'
                    }`}
                  >
                    {fetchState.status === 'word-fetched' ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Fetched (word-by-word)</span>
                      </>
                    ) : fetchState.status === 'line-only' ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Fetched (line-by-line)</span>
                      </>
                    ) : fetchState.status === 'failed' ? (
                      <>
                        <RefreshCw className="h-4 w-4" />
                        <span>Retry Fetch lyrics</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        <span>Fetch lyrics</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Confirmation card when audio file had no embedded lyrics */}
            {noLyricsPromptOpen && !summary && fetchState.status === 'idle' && (
              <div
                className="flex flex-col gap-3 rounded-[18px] border border-[var(--m3-outline)] bg-[var(--m3-surface-container-high)] p-4"
                data-testid="no-lyrics-prompt"
                role="region"
                aria-label="No embedded lyrics found"
              >
                <p className="text-sm font-semibold text-[var(--m3-on-surface)]">
                  No lyrics found in this file. Get word-by-word lyrics online?
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="no-lyrics-yes"
                    onClick={() => void handleFetchOnlineLyrics()}
                    className="m3-btn m3-btn-primary min-h-[44px] flex-1 px-4 text-xs font-bold"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    data-testid="no-lyrics-no"
                    onClick={() => {
                      setNoLyricsPromptOpen(false);
                      setTab('paste');
                    }}
                    className="m3-btn m3-btn-outlined min-h-[44px] flex-1 px-4 text-xs"
                  >
                    No
                  </button>
                </div>
              </div>
            )}

            {/* Line-only warning box (red info box as requested) */}
            {fetchState.status === 'line-only' && (
              <div
                className="flex flex-col gap-3 rounded-[16px] border border-red-500/70 bg-red-500/12 p-3.5 text-xs text-red-100"
                data-testid="line-only-warning"
                role="alert"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <div>
                    <div className="font-bold text-red-300">Fetched line-by-line lyrics only</div>
                    <p className="mt-0.5 text-red-100/90">
                      Word-by-word timing wasn’t available from {fetchState.source}. You can continue with smooth word pacing, try another source, or tap to sync yourself.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleContinue}
                    className="m3-btn m3-btn-primary min-h-[40px] px-3.5 text-xs font-bold"
                  >
                    Continue
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFetchOnlineLyrics({ skipSources: triedSources })}
                    className="m3-btn m3-btn-secondary min-h-[40px] px-3.5 text-xs"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Try another source
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSyncLines(lyricLines.map((l) => l.text));
                      setSyncMarks([]);
                      setStep('sync');
                    }}
                    className="m3-btn m3-btn-outlined min-h-[40px] px-3.5 text-xs"
                  >
                    <Hand className="h-3.5 w-3.5" /> Tap to sync
                  </button>
                </div>
              </div>
            )}

            {/* Fetch failed state */}
            {fetchState.status === 'failed' && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--m3-error)] bg-[var(--m3-surface-container)] p-3 text-xs text-[var(--m3-error)]"
                data-testid="fetch-failed-box"
                role="alert"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Failed to fetch ({fetchState.reason}).</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleFetchOnlineLyrics()}
                  className="m3-btn m3-btn-outlined min-h-[38px] border-[var(--m3-error)] px-3 text-xs text-[var(--m3-error)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </button>
              </div>
            )}

            {lookupMessage && (
              <div
                className="rounded-[12px] bg-[var(--m3-surface-container)] px-3 py-2 text-xs text-[var(--m3-on-surface-variant)]"
                role="status"
              >
                {lookupMessage}
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-[14px] border border-[var(--m3-error)] bg-[var(--m3-surface-container)] p-3 text-xs text-[var(--m3-error)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {summary && (
              <div
                className={`rounded-[18px] p-3.5 ${
                  fetchState.status === 'word-fetched'
                    ? 'border border-emerald-500/40 bg-emerald-500/10'
                    : 'bg-[var(--m3-surface-container)]'
                }`}
                data-testid="import-summary"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--m3-on-surface)]">
                    <CheckCircle2
                      className={`h-4 w-4 ${
                        fetchState.status === 'word-fetched' ? 'text-emerald-400' : 'text-[var(--m3-primary)]'
                      }`}
                    />
                    <span>
                      {summary.lineCount} lines · {summary.wordCount} words
                    </span>
                  </div>
                  <span className="rounded-full bg-[var(--m3-secondary-container)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--m3-on-secondary-container)]">
                    {timingLabel}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={openLineEditor} className="m3-btn m3-btn-secondary min-h-[38px] px-3.5 text-xs">
                    <Edit3 className="h-3.5 w-3.5" /> Edit lines & timing
                  </button>
                  {lyricLines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSyncLines(lyricLines.map((l) => l.text));
                        setSyncMarks([]);
                        setStep('sync');
                      }}
                      className="m3-btn m3-btn-text min-h-[38px] px-3.5 text-xs"
                    >
                      <Hand className="h-3.5 w-3.5" /> Re-sync by tapping
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
