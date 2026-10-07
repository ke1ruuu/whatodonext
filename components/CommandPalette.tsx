'use client';

import React, { useState, useEffect } from 'react';
import { Goal } from '@/types';
import { soundFX } from '@/lib/soundFX';
import {
  Search,
  Plus,
  Play,
  Moon,
  Sun,
  Volume2,
  VolumeX,
  Download,
  Layers,
  Settings,
  Sparkles,
  Zap,
} from 'lucide-react';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  goals: Goal[];
  onSelectGoal: (goalId: string) => void;
  onOpenPromptModal: () => void;
  onOpenFocusModal: () => void;
  onOpenSettings: () => void;
  onToggleDarkMode: () => void;
  isDarkMode: boolean;
  onToggleMute: () => void;
  isMuted: boolean;
  onExportData: () => void;
  onFilterTime: (minutes: number | undefined) => void;
  onFilterEnergy: (energy: 'low' | 'medium' | 'high' | 'any') => void;
}

interface CommandItem {
  id: string;
  title: string;
  category: 'Goals' | 'Focus' | 'Filters' | 'System';
  icon: React.ReactNode;
  action: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  goals,
  onSelectGoal,
  onOpenPromptModal,
  onOpenFocusModal,
  onOpenSettings,
  onToggleDarkMode,
  isDarkMode,
  onToggleMute,
  isMuted,
  onExportData,
  onFilterTime,
  onFilterEnergy,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        soundFX.playClick();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!isOpen) return null;

  const commands: CommandItem[] = [
    // Goals
    ...goals.map((g) => ({
      id: `goal-${g.id}`,
      title: `Switch Goal: ${g.title}`,
      category: 'Goals' as const,
      icon: <Layers className="w-4 h-4 text-black dark:text-white" />,
      action: () => {
        onSelectGoal(g.id);
        onClose();
      },
    })),
    // Actions
    {
      id: 'new-goal',
      title: 'Create New Goal Prompt...',
      category: 'Focus' as const,
      icon: <Plus className="w-4 h-4 text-black dark:text-white" />,
      action: () => {
        onClose();
        onOpenPromptModal();
      },
    },
    {
      id: 'focus-mode',
      title: 'Launch Zen Focus Mode',
      category: 'Focus' as const,
      icon: <Play className="w-4 h-4 text-[var(--fg)]" />,
      action: () => {
        onClose();
        onOpenFocusModal();
      },
    },
    {
      id: 'settings',
      title: 'Open Settings & Keyboard Shortcuts',
      category: 'System' as const,
      icon: <Settings className="w-4 h-4 text-[var(--fg)]" />,
      action: () => {
        onClose();
        onOpenSettings();
      },
    },
    // Filters
    {
      id: 'filter-15m',
      title: 'Filter Quick Actions (≤ 15 mins)',
      category: 'Filters' as const,
      icon: <Sparkles className="w-4 h-4 text-black dark:text-white" />,
      action: () => {
        onFilterTime(15);
        onClose();
      },
    },
    {
      id: 'filter-low-energy',
      title: 'Filter Low Energy Tasks (Quick Win)',
      category: 'Filters' as const,
      icon: <Zap className="w-4 h-4 text-black dark:text-white" />,
      action: () => {
        onFilterEnergy('low');
        onClose();
      },
    },
    {
      id: 'filter-reset',
      title: 'Reset All Filters (Show All Next Actions)',
      category: 'Filters' as const,
      icon: <Sparkles className="w-4 h-4 text-black/60 dark:text-white/60" />,
      action: () => {
        onFilterTime(undefined);
        onFilterEnergy('any');
        onClose();
      },
    },
    // System
    {
      id: 'toggle-theme',
      title: isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
      category: 'System' as const,
      icon: isDarkMode ? <Sun className="w-4 h-4 text-black dark:text-white" /> : <Moon className="w-4 h-4 text-black dark:text-white" />,
      action: () => {
        onToggleDarkMode();
        onClose();
      },
    },
    {
      id: 'toggle-mute',
      title: isMuted ? 'Unmute Sound Effects' : 'Mute Sound Effects',
      category: 'System' as const,
      icon: isMuted ? <VolumeX className="w-4 h-4 text-black/40 dark:text-white/40" /> : <Volume2 className="w-4 h-4 text-black dark:text-white" />,
      action: () => {
        onToggleMute();
        onClose();
      },
    },
    {
      id: 'export-data',
      title: 'Export JSON Backup',
      category: 'System' as const,
      icon: <Download className="w-4 h-4 text-zinc-500" />,
      action: () => {
        onExportData();
        onClose();
      },
    },
  ];

  const filteredCommands = commands.filter((cmd) =>
    cmd.title.toLowerCase().includes(query.toLowerCase())
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % (filteredCommands.length || 1));
      soundFX.playClick();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredCommands.length) % (filteredCommands.length || 1));
      soundFX.playClick();
    } else if (e.key === 'Enter' && filteredCommands[selectedIndex]) {
      e.preventDefault();
      soundFX.playPop();
      filteredCommands[selectedIndex].action();
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div className="scrim animate-fade-in z-50 flex items-start justify-center p-4 pt-[14vh]" role="dialog" aria-modal="true" aria-label="Search and commands">
      <div className="glass-modal sheet-split animate-entrance relative w-full max-w-xl">
        {/* Search Bar */}
        <div className="hairline flex shrink-0 items-center px-4 py-3.5">
          <Search className="w-4 h-4 t-tertiary mr-2.5 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Type a command or search goals…"
            autoFocus
            className="type-body w-full bg-transparent outline-none placeholder:text-[var(--fg-tertiary)]"
          />
          <span className="kbd shrink-0">esc</span>
        </div>

        {/* Results List */}
        <div className="sheet-body max-h-[min(24rem,52vh)] space-y-0.5 p-2">
          {filteredCommands.length === 0 ? (
            <p className="type-label py-10 text-center">
              No matching actions or goals.
            </p>
          ) : (
            filteredCommands.map((cmd, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={cmd.id}
                  onClick={() => {
                    soundFX.playPop();
                    cmd.action();
                  }}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className="row type-body w-full justify-between text-left"
                  data-selected={isSelected}
                  aria-selected={isSelected}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="t-secondary shrink-0">{cmd.icon}</span>
                    <span className="truncate">{cmd.title}</span>
                  </span>
                  <span className="type-eyebrow shrink-0">{cmd.category}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

