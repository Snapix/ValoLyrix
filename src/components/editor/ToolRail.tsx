import React from 'react';
import {
  Music,
  Image as ImageIcon,
  Type,
  Video,
  Move,
  ArrowRightLeft,
  Sparkles,
  Download,
} from 'lucide-react';
import type { MenuCategory } from '../../types/project';
import { useProjectStore } from '../../store/useProjectStore';

export const MENU_ITEMS: { id: MenuCategory; label: string; icon: React.ReactNode }[] = [
  { id: 'audio', label: 'Audio', icon: <Music className="h-4 w-4" /> },
  { id: 'media', label: 'Media', icon: <ImageIcon className="h-4 w-4" /> },
  { id: 'text', label: 'Text', icon: <Type className="h-4 w-4" /> },
  { id: 'camera', label: 'Camera', icon: <Video className="h-4 w-4" /> },
  { id: 'motion', label: 'Motion', icon: <Move className="h-4 w-4" /> },
  { id: 'transitions', label: 'Transitions', icon: <ArrowRightLeft className="h-4 w-4" /> },
  { id: 'effects', label: 'Effects', icon: <Sparkles className="h-4 w-4" /> },
  { id: 'export', label: 'Export', icon: <Download className="h-4 w-4" /> },
];

interface ToolRailProps {
  orientation: 'vertical' | 'horizontal';
  onSelectCategory?: (cat: MenuCategory) => void;
}

export function ToolRail({ orientation, onSelectCategory }: ToolRailProps) {
  const activeCategory = useProjectStore((s) => s.activeCategory);
  const setActiveCategory = useProjectStore((s) => s.setActiveCategory);
  const setShowExportModal = useProjectStore((s) => s.setShowExportModal);

  const handleSelect = (id: MenuCategory) => {
    if (id === 'export') {
      setShowExportModal(true);
      return;
    }
    setActiveCategory(id);
    onSelectCategory?.(id);
  };

  if (orientation === 'horizontal') {
    return (
      <div className="relative shrink-0 border-t border-border bg-black">
      <nav
        aria-label="Editor tools"
        className="flex items-stretch gap-1.5 overflow-x-auto px-2 py-2 pr-16 [scrollbar-width:thin]"
        style={{ paddingBottom: 'max(6px, var(--sab))' }}
      >
        {MENU_ITEMS.map((item) => {
          const active = activeCategory === item.id && item.id !== 'export';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`touch-target flex min-h-[62px] min-w-[70px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-2.5 py-2 text-[11px] font-semibold ${
                active
                  ? 'border border-accent bg-bg-active text-text-primary'
                  : 'border border-transparent text-text-secondary hover:bg-bg-hover hover:text-text-primary'
              }`}
            >
              {item.icon}
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>
      <span aria-hidden="true" className="pointer-events-none absolute right-0 top-0 flex h-full items-center border-l border-border-strong bg-black px-2 text-[10px] font-medium text-text-secondary">More →</span>
      </div>
    );
  }

  return (
    <nav
      aria-label="Editor tools"
      className="flex w-16 shrink-0 flex-col items-center gap-1 border-r border-border bg-bg-surface py-2"
    >
      {MENU_ITEMS.map((item) => {
        const active = activeCategory === item.id && item.id !== 'export';
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelect(item.id)}
            className={`flex w-14 flex-col items-center justify-center gap-1 rounded-sm py-2 text-[10px] font-medium ${
              active
                ? 'border border-accent bg-bg-active text-text-primary'
                : 'border border-transparent text-text-secondary hover:bg-bg-hover hover:text-text-primary'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
