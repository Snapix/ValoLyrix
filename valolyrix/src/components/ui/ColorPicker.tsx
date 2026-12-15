import React from 'react';
import { useProjectStore } from '../../store/useProjectStore';

interface ColorPickerProps { label: string; value: string; onChange: (color: string) => void; }

export function ColorPicker({ label, value, onChange }: ColorPickerProps) {
  const recentColors = useProjectStore((s) => s.recentColors);
  const pushRecentColor = useProjectStore((s) => s.pushRecentColor);

  const handleSelect = (hex: string) => {
    onChange(hex);
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) pushRecentColor(hex);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-text-secondary">{label}</span>
        <div className="flex items-center gap-1.5">
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#ffffff'}
            onChange={(e) => handleSelect(e.target.value)}
            className="h-6 w-7 cursor-pointer rounded-sm border border-border bg-bg-base p-0.5"
          />
          <input
            type="text"
            value={value}
            onChange={(e) => handleSelect(e.target.value)}
            className="w-20 rounded-sm border border-border bg-bg-base px-1.5 py-0.5 font-mono text-xs text-text-primary outline-none focus:border-accent"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {recentColors.map((swatch) => (
          <button
            key={swatch}
            type="button"
            onClick={() => handleSelect(swatch)}
            title={swatch}
            className={`h-4 w-4 rounded-sm border ${
              swatch.toLowerCase() === value.toLowerCase() ? 'border-accent' : 'border-border-strong'
            }`}
            style={{ backgroundColor: swatch }}
          />
        ))}
      </div>
    </div>
  );
}
