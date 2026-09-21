'use client';

import React from 'react';
import {
  BarChart3,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { type Origin, originOf } from '@/lib/themeTransition';

interface DockProps {
  onOpenPromptModal: () => void;
  onOpenStatsModal: () => void;
  onOpenCommandPalette: () => void;
  onToggleSidebar: () => void;
  isSidebarVisible: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  isDarkMode: boolean;
  /** Given the centre of the switch, so the appearance can sweep out of it. */
  onToggleDarkMode: (origin?: Origin | null) => void;
  streakDays: number;
}

/**
 * The dock.
 *
 * Every window-level control, stood up on the right edge in a floating capsule
 * inset from the window. Two clusters: the panel and search controls on top,
 * then the appearance and progress controls, then the one primary action at the
 * bottom where the hand rests. Reading up from the bottom edge — new goal,
 * progress, appearance, sound.
 *
 * The app name is not here. A single-window Mac app does not need to print its
 * own name in its chrome; the window title carries it, and the first line of
 * the page is the next action, which is what you actually came for.
 */
export const Dock: React.FC<DockProps> = ({
  onOpenPromptModal,
  onOpenStatsModal,
  onOpenCommandPalette,
  onToggleSidebar,
  isSidebarVisible,
  isMuted,
  onToggleMute,
  isDarkMode,
  onToggleDarkMode,
  streakDays,
}) => {
  return (
    <div
      className="dock animate-fade-in"
      role="toolbar"
      aria-orientation="vertical"
      aria-label="Actions"
    >
      <button
        type="button"
        className="dock-btn"
        onClick={onToggleSidebar}
        aria-expanded={isSidebarVisible}
        aria-pressed={isSidebarVisible}
        title={isSidebarVisible ? 'Hide goals (⌘\\)' : 'Show goals (⌘\\)'}
      >
        <PanelLeft className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">
          {isSidebarVisible ? 'Hide goals' : 'Show goals'}
        </span>
      </button>

      <button
        type="button"
        className="dock-btn"
        onClick={onOpenCommandPalette}
        title="Search and commands (⌘K)"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Search and commands</span>
      </button>

      <span className="dock-sep" aria-hidden="true" />

      <button
        type="button"
        className="dock-btn"
        onClick={onToggleMute}
        aria-pressed={!isMuted}
        title={isMuted ? 'Unmute sounds' : 'Mute sounds'}
      >
        {isMuted ? (
          <VolumeX className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Volume2 className="h-4 w-4" aria-hidden="true" />
        )}
        <span className="sr-only">
          {isMuted ? 'Unmute sounds' : 'Mute sounds'}
        </span>
      </button>

      <button
        type="button"
        className="dock-btn"
        onClick={(event) => onToggleDarkMode(originOf(event.currentTarget))}
        data-theme-toggle
        title={isDarkMode ? 'Switch to light' : 'Switch to dark'}
      >
        {isDarkMode ? (
          <span key="sun" className="theme-icon-swap">
            <Sun className="h-4 w-4" aria-hidden="true" />
          </span>
        ) : (
          <span key="moon" className="theme-icon-swap">
            <Moon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
        <span className="sr-only">
          {isDarkMode
            ? 'Switch to light appearance'
            : 'Switch to dark appearance'}
        </span>
      </button>

      <button
        type="button"
        className="dock-btn"
        onClick={onOpenStatsModal}
        title={
          streakDays > 0 ? `Progress · ${streakDays}-day streak` : 'Progress'
        }
      >
        <BarChart3 className="h-4 w-4" aria-hidden="true" />
        {streakDays > 0 && (
          <span className="dock-badge" aria-hidden="true">
            {streakDays > 99 ? '99+' : streakDays}
          </span>
        )}
        <span className="sr-only">
          Progress{streakDays > 0 ? `, ${streakDays} day streak` : ''}
        </span>
      </button>

      <span className="dock-sep" aria-hidden="true" />

      <button
        type="button"
        className="dock-btn dock-primary"
        onClick={onOpenPromptModal}
        title="New goal (⌘N)"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">New goal</span>
      </button>
    </div>
  );
};
