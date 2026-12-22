import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileAudio,
  FileText,
  Loader2,
  Music,
  Search,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useProjectStore } from '../../store/useProjectStore';
import {
  buildImportSummary,
  fetchLrcLibLyrics,
  fetchAutoLyrics,
  fetchYtMusicLyrics,
  fetchZarzLyrics,
  parseLrc,
  readAudioMetadataAndLyrics,
  searchYtMusic,
  type ImportSummary,
  type YtSearchSong,
} from '../../engine/lyricImport';
import { saveAssetBlob } from '../../engine/storage';
import type { SongMeta } from '../../types/project';

type TabMode = 'upload' | 'search';

function formatTrimTime(seconds: number) { const m = Math.floor(seconds / 60); const s = Math.floor(seconds % 60); const tenth = Math.floor((seconds % 1) * 10); return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenth}`; }

export function ImportModal() {
  const open = useProjectStore((s) => s.showImportModal);
  const project = useProjectStore((s) => s.project);
  const projectId = project.id;
  const setShowImportModal = useProjectStore((s) => s.setShowImportModal);
  const applyImportedSong = useProjectStore((s) => s.applyImportedSong);

  const [tab, setTab] = useState<TabMode>('upload');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [songMeta, setSongMeta] = useState<SongMeta>({ title: '', artist: '', duration: 0 });
  const [appleMusicId, setAppleMusicId] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<YtSearchSong[]>([]);
  const [selectedYtSong, setSelectedYtSong] = useState<YtSearchSong | null>(null);

  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [trimEnabled, setTrimEnabled] = useState(false);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [trimStep, setTrimStep] = useState(false);
  const [trimPlaying, setTrimPlaying] = useState(false);
  const trimAudioRef = useRef<HTMLAudioElement | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timeoutRef.current) clearTimeout(timeoutRef.current); trimAudioRef.current?.pause(); }, []);
  // When returning from the mode picker (or reopening Import), repopulate
  // the form from the project so the song and timed lyrics are not lost.
  useEffect(() => {
    if (!open || !project.song) return;
    setSongMeta(project.song);
    const savedWords = project.tracks
      .filter((track) => track.type === 'text')
      .flatMap((track) => track.clips)
      .filter((clip) => clip.text)
      .map((clip) => ({
        text: clip.text || '',
        start: clip.start,
        end: clip.start + clip.duration,
        lineId: clip.lineId || clip.id,
      }));
    if (savedWords.length) {
      setSummary(buildImportSummary(
        savedWords,
        project.song.timingType || 'plain',
        project.song.lyricsSource || 'Saved project',
        project.song.duration,
      ));
      setLookupMessage('Song and lyrics are loaded in this project.');
    }
  }, [open, project.id]);
  useEffect(() => { const audio = trimAudioRef.current; if (!audio || !trimStep) return; audio.pause(); setTrimPlaying(false); audio.currentTime = trimStart; }, [trimStart, trimStep]);
  useEffect(() => { const audio = trimAudioRef.current; if (!audio || !trimStep) return; if (audio.currentTime > trimEnd) audio.currentTime = trimEnd; if (audio.currentTime >= trimEnd) { audio.pause(); setTrimPlaying(false); } }, [trimEnd, trimStep]);
  const toggleTrimPreview = async () => { const audio = trimAudioRef.current; if (!audio) return; if (trimPlaying) { audio.pause(); setTrimPlaying(false); return; } if (audio.currentTime < trimStart || audio.currentTime >= trimEnd) audio.currentTime = trimStart; try { await audio.play(); setTrimPlaying(true); } catch { setError('Could not play audio preview.'); } };

  const runWithTimeout = async (fn: () => Promise<void>) => {
    setError(null);
    setLoading(true);
    let timedOut = false;
    timeoutRef.current = setTimeout(() => {
      timedOut = true;
      setLoading(false);
      setError('Lyrics lookup timed out after 30 seconds. You can upload an .lrc file directly.');
    }, 30000);
    try {
      await fn();
    } catch (err: any) {
      if (!timedOut) setError(err?.message || 'Import step failed.');
    } finally {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (!timedOut) setLoading(false);
    }
  };

  const handleAudioUpload = async (file: File) => {
    await runWithTimeout(async () => {
      const audioUrl = URL.createObjectURL(file);
      await saveAssetBlob(`audio-${projectId}`, file).catch(() => {});
      const parsed = await readAudioMetadataAndLyrics(file);
      let duration = parsed.duration;
      if (!duration || !Number.isFinite(duration)) {
        duration = await new Promise<number>((resolve) => {
          const el = new Audio(audioUrl);
          el.onloadedmetadata = () => resolve(Number.isFinite(el.duration) ? el.duration : 0);
          el.onerror = () => resolve(0);
        });
      }
      setAudioFile(file);
      setTrimStart(0);
      setTrimEnd(duration);
      setTrimEnabled(false);
      const filenameTitle = file.name.replace(/\.[^.]+$/, '').trim();
      const filenameParts = filenameTitle.split(/\\s+-\\s+/);
      const inferredTitle = parsed.title && parsed.title !== filenameTitle ? parsed.title : (filenameParts.length > 1 ? filenameParts.slice(1).join(' - ') : filenameTitle);
      const inferredArtist = parsed.artist !== 'Unknown Artist' ? parsed.artist : (filenameParts.length > 1 ? filenameParts[0] : '');
      const resolvedTitle = inferredTitle;
      const resolvedArtist = inferredArtist || (parsed.artist === 'Unknown Artist' ? '' : parsed.artist);
      const resolvedMeta = {
        title: resolvedTitle,
        artist: resolvedArtist,
        duration,
        coverArtUrl: parsed.coverArtUrl,
        audioSrc: audioUrl,
        audioFileName: file.name,
      };
      setSongMeta(resolvedMeta);

      if (parsed.words.length > 0) {
        setSummary(buildImportSummary(parsed.words, parsed.timingType, 'Embedded Audio Tags', duration));
        setLookupMessage('Lyrics found inside the audio file.');
        return;
      }

      setSummary(null);
      if (resolvedTitle) {
        setLookupMessage('Reading song metadata and searching lyric sources…');
        try {
          const found = await fetchAutoLyrics(resolvedTitle, resolvedArtist, duration);
          setSummary(buildImportSummary(found.words, found.timingType, found.source, duration));
          setLookupMessage(`Lyrics found using ${found.source}.`);
        } catch (lookupError: any) {
          setLookupMessage(lookupError?.message || 'No lyrics found automatically. You can retry below or upload an LRC file.');
        }
      } else {
        setLookupMessage('Song title was read from the filename. Add the artist for a more accurate lyric match.');
      }
    });
  };

  const handleLrcUpload = async (file: File) => {
    await runWithTimeout(async () => {
      const text = await file.text();
      const parsed = parseLrc(text, songMeta.duration || 180);
      if (!parsed.words.length) throw new Error('The uploaded .lrc file contained no readable lyrics.');
      setSummary(buildImportSummary(parsed.words, parsed.timingType, `LRC (${file.name})`, songMeta.duration));
    });
  };

  const handleFetchLyricsPipeline = async () => {
    await runWithTimeout(async () => {
      if (appleMusicId.trim()) {
        try {
          const zarz = await fetchZarzLyrics(appleMusicId.trim());
          setSummary(buildImportSummary(zarz.words, zarz.timingType, zarz.source, songMeta.duration));
          return;
        } catch (err: any) {
          setError(`${err.message} Trying fallback sources...`);
        }
      }

      if (songMeta.title && songMeta.artist && songMeta.artist !== 'Unknown Artist') {
        try {
          const automatic = await fetchAutoLyrics(songMeta.title, songMeta.artist, songMeta.duration);
          setSummary(buildImportSummary(automatic.words, automatic.timingType, automatic.source, songMeta.duration));
          setLookupMessage(`Lyrics found using ${automatic.source}.`);
          return;
        } catch {}
        try {
          const lrc = await fetchLrcLibLyrics(songMeta.title, songMeta.artist, songMeta.duration);
          if (lrc.words.length) {
            setSummary(buildImportSummary(lrc.words, lrc.timingType, lrc.source, songMeta.duration));
            return;
          }
        } catch {}
      }

      if (selectedYtSong?.videoId) {
        const ytm = await fetchYtMusicLyrics(selectedYtSong.videoId);
        setSummary(buildImportSummary(ytm.words, ytm.timingType, ytm.source, songMeta.duration));
        return;
      }

      throw new Error('Could not find synced lyrics automatically. Upload an .lrc file or enter an Apple Music track ID.');
    });
  };

  const handleYtSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    await runWithTimeout(async () => {
      const results = await searchYtMusic(searchQuery);
      setSearchResults(results);
    });
  };

  const handleSelectYtSong = (song: YtSearchSong) => {
    setSelectedYtSong(song);
    const thumb = song.thumbnails[song.thumbnails.length - 1]?.url;
    const artistNames = song.artists.map((a) => a.name).join(', ') || 'Unknown Artist';
    const nextMeta = {
      ...songMeta,
      title: song.name,
      artist: artistNames,
      duration: songMeta.duration || Number(song.duration) || 180,
      coverArtUrl: thumb || songMeta.coverArtUrl,
    };
    setSongMeta(nextMeta);
    setLookupMessage('Song selected. Searching for lyrics…');
    void runWithTimeout(async () => {
      const found = await fetchAutoLyrics(nextMeta.title, nextMeta.artist, nextMeta.duration);
      setSummary(buildImportSummary(found.words, found.timingType, found.source, nextMeta.duration));
      setLookupMessage(`Lyrics found using ${found.source}.`);
    }).catch(() => {});
  };

  const handleContinue = () => {
    if (audioFile && songMeta.duration > 0 && !trimStep) { setTrimStep(true); setTrimEnabled(true); setTrimStart(0); setTrimEnd(songMeta.duration); return; }
    const words = summary?.words || [];
    const finalMeta: SongMeta = {
      ...songMeta,
      title: songMeta.title || audioFile?.name.replace(/\.[^.]+$/, '') || 'My Lyric Video',
      artist: songMeta.artist || 'Unknown Artist',
      duration: trimEnabled ? Math.max(0.1, trimEnd - trimStart) : (songMeta.duration || Math.max(15, summary?.maxLyricTime || 30)),
      trimStart: trimEnabled ? trimStart : 0,
      trimEnd: trimEnabled ? trimEnd : songMeta.duration,
      lyricsSource: summary?.source || 'Manual',
      timingType: summary?.timingType || 'plain',
    };
    const selectedWords = trimEnabled ? words.filter((word) => word.end > trimStart && word.start < trimEnd).map((word) => ({ ...word, start: Math.max(0, word.start - trimStart), end: Math.min(trimEnd, word.end) - trimStart })) : words;
    applyImportedSong(finalMeta, selectedWords);
  };

  const lyricLines = (() => {
    const map = new Map<string, { id: string; start: number; end: number; text: string }>();
    for (const word of summary?.words || []) {
      const current = map.get(word.lineId);
      if (current) {
        current.start = Math.min(current.start, word.start);
        current.end = Math.max(current.end, word.end);
        current.text += (current.text ? ' ' : '') + word.text;
      } else map.set(word.lineId, { id: word.lineId, start: word.start, end: word.end, text: word.text });
    }
    return [...map.values()].sort((x, y) => x.start - y.start);
  })();
  const firstTrimLine = lyricLines.findIndex((line) => Math.abs(line.start - trimStart) < 0.06);
  const lastTrimLine = lyricLines.findIndex((line) => Math.abs(line.end - trimEnd) < 0.08);
  const chooseTrimLine = (index: number) => {
    const line = lyricLines[index];
    if (!line) return;
    if (firstTrimLine < 0 || index <= firstTrimLine) {
      setTrimStart(line.start);
      if (trimEnd <= line.end) setTrimEnd(Math.min(songMeta.duration, line.end + 0.1));
    } else {
      setTrimEnd(Math.max(line.end, trimStart + 0.1));
    }
    if (trimAudioRef.current) {
      trimAudioRef.current.pause();
      trimAudioRef.current.currentTime = line.start;
      setTrimPlaying(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => setShowImportModal(false)}
      title={trimStep ? "Trim Song" : "Import Song & Lyrics"}
      subtitle={trimStep ? "Preview the selected section before adding it to your timeline." : "Upload audio + .lrc (or embedded FLAC/MP4 lyrics), or search YT Music metadata"}
      maxWidthClass="max-w-xl"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          {trimStep ? <>
            <button type="button" onClick={() => { trimAudioRef.current?.pause(); setTrimPlaying(false); setTrimStep(false); }} className="rounded-sm border border-border bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary">Back</button>
            <button type="button" onClick={handleContinue} className="rounded-sm bg-accent px-4 py-1.5 text-xs font-semibold text-accent-contrast">Add to Timeline</button>
          </> : <>
            <button type="button" onClick={() => setShowImportModal(false)} className="rounded-sm border border-border bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary">Skip to Editor</button>
            <button type="button" data-testid="import-continue-btn" onClick={handleContinue} disabled={!audioFile && !summary && !selectedYtSong} className="rounded-sm bg-accent px-4 py-1.5 text-xs font-semibold text-accent-contrast disabled:opacity-40">Next</button>
          </>}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {trimStep ? (
          <section className="flex flex-col gap-4">
            <audio ref={trimAudioRef} src={songMeta.audioSrc} preload="auto" onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= trimEnd) { e.currentTarget.pause(); e.currentTarget.currentTime = trimEnd; setTrimPlaying(false); } }} onEnded={() => setTrimPlaying(false)} />
            <div className="flex items-center gap-3 rounded-sm border border-border bg-bg-base p-3">
              {songMeta.coverArtUrl ? <img src={songMeta.coverArtUrl} alt="" className="h-14 w-14 rounded-sm object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-sm bg-bg-elevated"><Music className="h-6 w-6 text-text-muted" /></div>}
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-text-primary">{songMeta.title || audioFile?.name}</div><div className="truncate text-xs text-text-secondary">{songMeta.artist || "Unknown Artist"}</div><div className="text-[11px] text-text-muted">{formatTrimTime(songMeta.duration)} total</div></div>
            </div>
            <div className="rounded-xl border border-border bg-bg-base p-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div><div className="text-sm font-semibold text-text-primary">Choose your section</div><div className="text-xs text-text-muted">Tap a lyric to set the start, then tap a later lyric to set the end.</div></div>
                <span className="shrink-0 rounded-full bg-bg-elevated px-2.5 py-1 font-mono text-xs text-text-primary">{formatTrimTime(trimEnd - trimStart)}</span>
              </div>
              {lyricLines.length ? (
                <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
                  {lyricLines.map((line, index) => {
                    const isStart = index === firstTrimLine;
                    const isEnd = index === lastTrimLine;
                    const inRange = line.start >= trimStart && line.end <= trimEnd;
                    return (
                      <button key={line.id} type="button" onClick={() => chooseTrimLine(index)}
                        className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${isStart || isEnd ? 'border-accent bg-accent/15' : inRange ? 'border-border bg-bg-elevated' : 'border-transparent hover:bg-bg-hover'}`}>
                        <span className="w-12 shrink-0 font-mono text-[11px] text-text-muted">{formatTrimTime(line.start)}</span>
                        <span className="min-w-0 flex-1 text-sm text-text-primary">{line.text}</span>
                        {isStart ? <span className="text-[10px] font-bold uppercase text-accent">Start</span> : isEnd ? <span className="text-[10px] font-bold uppercase text-accent">End</span> : null}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-lg bg-bg-elevated p-4 text-sm text-text-secondary">
                  No timestamped lyrics are available yet. Upload an LRC file or retry lyric lookup to select a section by lyric.
                </div>
              )}
              <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs">
                <span className="text-text-muted">In {formatTrimTime(trimStart)}</span>
                <span className="text-text-muted">Out {formatTrimTime(trimEnd)}</span>
                <button type="button" onClick={() => { setTrimStart(0); setTrimEnd(songMeta.duration); }} className="font-medium text-accent">Reset</button>
              </div>
            </div>
            <div className="flex items-center justify-center gap-3 rounded-sm border border-border bg-bg-base p-3">
              <button type="button" onClick={() => { if (trimAudioRef.current) trimAudioRef.current.currentTime = trimStart; }} className="rounded-sm border border-border bg-bg-elevated p-2 text-text-secondary" aria-label="Return to trim start"><RotateCcw className="h-4 w-4" /></button>
              <button type="button" onClick={() => void toggleTrimPreview()} className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-accent-contrast" aria-label={trimPlaying ? "Pause preview" : "Play selected section"}>{trimPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}</button>
              <span className="font-mono text-xs text-text-secondary">{formatTrimTime(trimStart)} – {formatTrimTime(trimEnd)}</span>
            </div>
            <p className="text-[11px] text-text-muted">Only this section will be placed on the timeline. Lyrics inside the selection are kept and shifted to start at 00:00.</p>
          </section>
        ) : (
          <>
        <div className="grid grid-cols-2 gap-1 rounded-sm border border-border bg-bg-base p-1">
          <button
            type="button"
            onClick={() => setTab('upload')}
            className={`flex items-center justify-center gap-1.5 rounded-sm py-1.5 text-xs font-medium ${
              tab === 'upload' ? 'border border-border-strong bg-bg-elevated text-text-primary' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Audio & LRC
          </button>
          <button
            type="button"
            onClick={() => setTab('search')}
            className={`flex items-center justify-center gap-1.5 rounded-sm py-1.5 text-xs font-medium ${
              tab === 'search' ? 'border border-border-strong bg-bg-elevated text-text-primary' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            Search YT Music
          </button>
        </div>

        {tab === 'upload' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-border-strong bg-bg-base p-4 text-center hover:border-accent">
              <FileAudio className="h-6 w-6 text-accent" />
              <span className="text-xs font-medium text-text-primary">{audioFile ? audioFile.name : 'Choose Audio File'}</span>
              <span className="text-[11px] text-text-muted">MP3, FLAC, M4A, WAV (reads embedded lyrics)</span>
              <input
                type="file"
                accept="audio/*,.flac,.mp3,.m4a,.wav,.ogg"
                data-testid="audio-file-input"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleAudioUpload(f); }}
              />
            </label>

            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-border-strong bg-bg-base p-4 text-center hover:border-accent">
              <FileText className="h-6 w-6 text-text-secondary" />
              <span className="text-xs font-medium text-text-primary">Upload .LRC File (Optional)</span>
              <span className="text-[11px] text-text-muted">Line or enhanced word-timed LRC</span>
              <input
                type="file"
                accept=".lrc,.txt,text/plain"
                data-testid="lrc-file-input"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleLrcUpload(f); }}
              />
            </label>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <form onSubmit={handleYtSearch} className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search song title or artist..."
                className="min-w-0 flex-1 rounded-sm border border-border bg-bg-base px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent"
              />
              <button
                type="submit"
                disabled={loading}
                className="rounded-sm bg-accent px-3 py-1.5 text-xs font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
              >
                Search
              </button>
            </form>

            {searchResults.length > 0 && (
              <div className="max-h-44 divide-y divide-border overflow-y-auto rounded-sm border border-border bg-bg-base">
                {searchResults.map((song) => {
                  const active = selectedYtSong?.videoId === song.videoId;
                  return (
                    <button
                      key={song.videoId}
                      type="button"
                      onClick={() => handleSelectYtSong(song)}
                      className={`flex w-full items-center gap-2.5 px-2.5 py-2 text-left hover:bg-bg-hover ${active ? 'bg-bg-active' : ''}`}
                    >
                      {song.thumbnails[0]?.url ? (
                        <img src={song.thumbnails[0].url} alt="" className="h-9 w-9 shrink-0 rounded-sm object-cover" />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-bg-elevated">
                          <Music className="h-4 w-4 text-text-muted" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-text-primary">{song.name}</div>
                        <div className="truncate text-[11px] text-text-secondary">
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

        <div className="rounded-sm border border-border bg-bg-base p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-primary">Auto-Fetch Synced Lyrics</span>
            <span className="text-[10px] text-text-muted">Zarz Apple Music → LRCLIB → YT Music</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={songMeta.title}
              onChange={(e) => setSongMeta((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Song title (read from audio tags)"
              aria-label="Song title"
              className="min-w-0 rounded-sm border border-border bg-bg-surface px-2.5 py-2 text-xs text-text-primary outline-none focus:border-accent"
            />
            <input
              type="text"
              value={songMeta.artist}
              onChange={(e) => setSongMeta((prev) => ({ ...prev, artist: e.target.value }))}
              placeholder="Artist (read from audio tags)"
              aria-label="Song artist"
              className="min-w-0 rounded-sm border border-border bg-bg-surface px-2.5 py-2 text-xs text-text-primary outline-none focus:border-accent"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={appleMusicId}
              onChange={(e) => setAppleMusicId(e.target.value)}
              placeholder="Optional Apple Music ID (word-timing lookup)"
              aria-label="Apple Music track ID"
              className="min-w-0 flex-1 rounded-sm border border-border bg-bg-surface px-2.5 py-1.5 text-xs text-text-primary outline-none focus:border-accent"
            />
            <button
              type="button"
              disabled={loading || (!appleMusicId.trim() && !songMeta.title && !selectedYtSong)}
              onClick={() => void handleFetchLyricsPipeline()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-border-strong bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-hover disabled:opacity-40"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-accent" />}
              Fetch Lyrics
            </button>
          </div>
        </div>


        {lookupMessage && (
          <div className="rounded-sm border border-border bg-bg-base px-3 py-2 text-[11px] text-text-secondary" role="status">{lookupMessage}</div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-sm border border-danger bg-bg-base p-2.5 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {summary && (
          <div className="rounded-sm border border-success bg-bg-base p-3" data-testid="import-summary">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-success">
              <CheckCircle2 className="h-4 w-4" />
              Lyrics Ready — Check Summary
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-sm border border-border bg-bg-surface p-2">
                <div className="text-[10px] text-text-muted">Lines</div>
                <div className="font-mono text-sm font-semibold text-text-primary">{summary.lineCount}</div>
              </div>
              <div className="rounded-sm border border-border bg-bg-surface p-2">
                <div className="text-[10px] text-text-muted">Words</div>
                <div className="font-mono text-sm font-semibold text-text-primary">{summary.wordCount}</div>
              </div>
              <div className="rounded-sm border border-border bg-bg-surface p-2">
                <div className="text-[10px] text-text-muted">Timing</div>
                <div className="font-mono text-sm font-semibold capitalize text-text-primary">{summary.timingType}</div>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-text-secondary">
              <span>Source: {summary.source}</span>
              {summary.durationMismatch && <span className="text-warning">Warning: Lyrics extend beyond audio duration</span>}
            </div>
          </div>
        )}
          </>
        )}
      </div>
    </Modal>
  );
}
