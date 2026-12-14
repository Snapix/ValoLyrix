import React, { useState } from 'react';
import { useProjectStore } from './projectStore';
import { EASES, VZ, vzoomWords } from './vzoom';

export default function V-ZoomPanel() {
  const [open, setOpen] = useState(false);
  const [id, setId] = useState('');
  const project = useProjectStore((state) => state.project);
  const updateProjectSettings = useProjectStore((state) => state.updateProjectSettings);
  const setPlayhead = useProjectStore((state) => state.setPlayhead);
  const settings = { ...VZ, ...project.vzoom };
  const setSettings = (patch) => updateProjectSettings({ vzoom: { ...settings, ...patch } });
  const words = vzoomWords(project);
  const selectedWord = words.find((word) => word.id === id);
  const wordSettings = settings.words || {};
  const override = wordSettings[id] || {};
  const setWord = (patch) => setSettings({
    words: { ...wordSettings, [id]: { ...override, ...patch } },
  });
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
          <header><b>Vzoom</b><button onClick={() => setOpen(false)}>Done</button></header>
          <label className="vz-row">
            Enable automatic word camera
            <input
              type="checkbox"
              checked={settings.on}
              onChange={(event) => setSettings({ on: event.target.checked })}
            />
          </label>
          {!words.length && <p>Import word-timed lyrics to generate a camera move for each word.</p>}
          {easingSelect(settings.ease, (ease) => setSettings({ ease }))}
          {slider('Zoom', settings.zoom, 1, 5, 0.1, (zoom) => setSettings({ zoom }))}
          {slider('Tilt (degrees)', settings.rot, 0, 45, 1, (rot) => setSettings({ rot }))}
          {slider('Move time (s)', settings.move, 0.05, 1.5, 0.05, (move) => setSettings({ move }))}
          {slider('Final full view (s)', settings.outro, 0.2, 3, 0.1, (outro) => setSettings({ outro }))}
          <label>
            Override one word
            <select
              value={id}
              onChange={(event) => {
                const nextId = event.target.value;
                setId(nextId);
                const word = words.find((item) => item.id === nextId);
                if (word) setPlayhead(word.start + Math.min(settings.move, word.duration * 0.9));
              }}
            >
              <option value="">Choose a word</option>
              {words.map((word) => (
                <option key={word.id} value={word.id}>
                  {word.props.text || word.props.label || word.id} ({word.start.toFixed(1)}s)
                </option>
              ))}
            </select>
          </label>
          {selectedWord && (
            <>
              {easingSelect(override.ease || '', (ease) => setWord({ ease }), true)}
              {slider('Word zoom', override.zoom, 1, 5, 0.1, (zoom) => setWord({ zoom }))}
              {slider('Word rotation', override.rot, -180, 180, 1, (rot) => setWord({ rot }))}
              {slider('Position across', override.x, 5, 95, 1, (x) => setWord({ x }))}
              {slider('Position down', override.y, 5, 95, 1, (y) => setWord({ y }))}
              <button
                onClick={() => {
                  const nextWords = { ...wordSettings };
                  delete nextWords[id];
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
