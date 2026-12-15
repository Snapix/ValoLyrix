import React from 'react';
import { Eye, EyeOff, Lock, Unlock, Layers, UserCheck, Type, Image as ImageIcon, Music, Video } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import type { Clip, TrackType } from '../../types/project';

export function LayersPanel() {
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectClip = useProjectStore((s) => s.selectClip);
  const toggleTrackVisible = useProjectStore((s) => s.toggleTrackVisible);
  const toggleTrackLocked = useProjectStore((s) => s.toggleTrackLocked);
  const toggleClipVisible = useProjectStore((s) => s.toggleClipVisible);
  const toggleClipLocked = useProjectStore((s) => s.toggleClipLocked);
  const setTextLayerModeScoped = useProjectStore((s) => s.setTextLayerModeScoped);

  const trackIcon = (type: TrackType) => {
    if (type === 'camera') return <Video className="h-3.5 w-3.5 text-accent" />;
    if (type === 'person') return <UserCheck className="h-3.5 w-3.5 text-success" />;
    if (type === 'text') return <Type className="h-3.5 w-3.5 text-text-primary" />;
    if (type === 'media') return <ImageIcon className="h-3.5 w-3.5 text-warning" />;
    return <Music className="h-3.5 w-3.5 text-text-secondary" />;
  };

  const renderTextLayerToggle = (clip: Clip) => {
    if (clip.type !== 'text') return null;
    const isFront = clip.layerMode === 'front';
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setTextLayerModeScoped(clip.id, isFront ? 'behind' : 'front');
        }}
        title="Toggle lyrics behind or in front of person cutout"
        className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-medium ${
          isFront
            ? 'border-accent bg-accent text-accent-contrast'
            : 'border-border bg-bg-base text-text-secondary hover:text-text-primary'
        }`}
      >
        {isFront ? 'In Front' : 'Behind'}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between border-b border-border pb-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-primary">
          <Layers className="h-3.5 w-3.5 text-accent" />
          Layers & Depth Order
        </span>
        <span className="text-[10px] text-text-muted">Top → Bottom</span>
      </div>

      <div className="flex flex-col divide-y divide-border rounded-sm border border-border bg-bg-base">
        {project.tracks.map((track) => (
          <div key={track.id} className="flex flex-col">
            <div className="flex items-center justify-between gap-1.5 bg-bg-surface px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                {trackIcon(track.type)}
                <span className="truncate text-xs font-medium text-text-primary">{track.name}</span>
                <span className="font-mono text-[10px] text-text-muted">({track.clips.length})</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleTrackVisible(track.id)}
                  title={track.visible ? 'Hide track' : 'Show track'}
                  className="flex h-6 w-6 items-center justify-center rounded-sm text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                >
                  {track.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-text-muted" />}
                </button>
                <button
                  type="button"
                  onClick={() => toggleTrackLocked(track.id)}
                  title={track.locked ? 'Unlock track' : 'Lock track'}
                  className="flex h-6 w-6 items-center justify-center rounded-sm text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                >
                  {track.locked ? <Lock className="h-3.5 w-3.5 text-warning" /> : <Unlock className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {track.clips.length > 0 && track.type !== 'camera' && (
              <div className="flex max-h-36 flex-col divide-y divide-border/50 overflow-y-auto pl-4">
                {track.clips.slice(0, 40).map((clip) => {
                  const selected = clip.id === selectedClipId;
                  return (
                    <div
                      key={clip.id}
                      onClick={() => selectClip(clip.id)}
                      className={`flex cursor-pointer items-center justify-between gap-1.5 px-2 py-1 text-xs ${
                        selected ? 'bg-bg-active text-text-primary' : 'text-text-secondary hover:bg-bg-hover'
                      }`}
                    >
                      <span className="truncate">{clip.name}</span>
                      <div className="flex shrink-0 items-center gap-1">
                        {renderTextLayerToggle(clip)}
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); toggleClipVisible(clip.id); }}
                          className="p-0.5 text-text-muted hover:text-text-primary"
                        >
                          {clip.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); toggleClipLocked(clip.id); }}
                          className="p-0.5 text-text-muted hover:text-text-primary"
                        >
                          {clip.locked ? <Lock className="h-3 w-3 text-warning" /> : <Unlock className="h-3 w-3" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
