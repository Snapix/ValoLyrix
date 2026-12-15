import React, { useState } from 'react';
import { useProjectStore } from './projectStore';
import { EASES, VZ, vzoomWords } from './vzoom';

export default function VZoomPanel() {
  const [open, setOpen] = useState(false);
  const [id, setId] = useState('');
  const project = useProjectStore((state) => state.project);
  const updateProjectSettings = useProjectStore((state) => state.updateProjectSettings);
  const setPlayhead = useProjectStore((state) => state.setPlayhead);
  const settings = { ...VZ, ...project.vzoom };
  const setSettings = (patch) => updateProjectSettings({ vzoom: { ...settings, ...patch } });
  const words = vzoomWords(project);
  const activeId = id || words[0]?.id || '';
  const selectedWord = words.find((word) => word.id === activeId);
  const wordSettings = settings.words || {};
  const override = wordSettings[activeId] || {};
  const setWord = (patch) => setSettings({
    words: { ...wordSettings, [activeId]: { ...override, ...patch } },
  });
  const clearWordFocus = () => {
    const nextWords = { ...wordSettings };
    const next = { ...(nextWords[activeId] || {}) };
    delete next.x;
    delete next.y;
    if (Object.keys(next).length) nextWords[activeId] = next;
    else delete nextWords[activeId];
    setSettings({ words: nextWords });
  };
  const slider = (label, value, min, max, step, onChange) => (
    <label key={label}>
      {label}<output>{value ?? 'auto'}</output>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value ?? (min + max) / 2}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
  const easingSelect = (value, onChange, allowDefault = false) => (
    <label>
      Animation
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {allowDefault && <option value="">Same as all</option>}
        {Object.keys(EASES).map((name) => <option key={name}>{name}</option>)}
      </select>
    </label>
  );

  return (
    <>
      <button
        className={`vz-toggle${settings.on ? ' on' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Vzoom
      </button>
      {open && (
        <div className="vz-panel" role="dialog" aria-label="V-Zoom camera controls">
          <header><div><b>V-Zoom camera</b><small>Footage zooms; lyrics stay locked in place</small></div><button onClick={() => setOpen(false)}>Done</button></header>
          <label className="vz-row">
            Automatic word tracking
            <input
              type="checkbox"
              checked={settings.on}
              onChange={(event) => setSettings({ on: event.target.checked })}
            />
          </label>
          {!words.length && <p>Import word-timed lyrics to generate a camera move for each word.</p>}
          <div className="vz-section-title">GLOBAL CAMERA</div>
          {slider('Zoom amount', settings.zoom, 1, 5, 0.1, (zoom) => setSettings({ zoom }))}
          {slider('Camera rotation', settings.rot, -30, 30, 1, (rot) => setSettings({ rot }))}
          {slider('Move duration', settings.move, 0.05, 1.5, 0.05, (move) => setSettings({ move }))}
          {slider('Return to full view', settings.outro, 0.2, 3, 0.1, (outro) => setSettings({ outro }))}
          {easingSelect(settings.ease, (ease) => setSettings({ ease }))}
          <label>
            Focus this word
            <select
              value={activeId}
              onChange={(event) => {
                const nextId = event.target.value;
                setId(nextId);
                const word = words.find((item) => item.id === nextId);
                if (word) setPlayhead(word.start + Math.min(settings.move, word.duration * 0.9));
              }}
            >
              <option value={words[0]?.id || ""}>First lyric word</option>
              {words.map((word) => (
                <option key={word.id} value={word.id}>
                  {word.props.text || word.props.label || word.id} ({word.start.toFixed(1)}s)
                </option>
              ))}
            </select>
          </label>
          {selectedWord && (
            <>
              <div className="vz-word-actions">
                <button type="button" onClick={() => setPlayhead(selectedWord.start)}>Jump to word</button>
                <button type="button" onClick={clearWordFocus}>Follow text position</button>
              </div>
              {slider('Camera zoom', override.zoom ?? settings.zoom, 1, 5, 0.1, (zoom) => setWord({ zoom }))}
              {slider('Focus horizontal', override.x ?? selectedWord.props?.x ?? 50, 5, 95, 1, (x) => setWord({ x }))}
              {slider('Focus vertical', override.y ?? selectedWord.props?.y ?? 53, 5, 95, 1, (y) => setWord({ y }))}
              {slider('Camera rotation', override.rot ?? 0, -30, 30, 1, (rot) => setWord({ rot }))}
              {easingSelect(override.ease || '', (ease) => setWord({ ease }), true)}
              <button
                onClick={() => {
                  const nextWords = { ...wordSettings };
                  delete nextWords[activeId];
                  setSettings({ words: nextWords });
                }}
              >
                Reset word
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
