'use client';

import React from 'react';
import {
  Moon,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { type Origin, originOf } from '@/lib/themeTransition';

interface DockProps {
  onOpenPromptModal: () => void;
  onOpenSettings: () => void;
  onOpenCommandPalette: () => void;
  onToggleSidebar: () => void;
  isSidebarVisible: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  isDarkMode: boolean;
  /** Given the centre of the switch, so the appearance can sweep out of it. */
  onToggleDarkMode: (origin?: Origin | null) => void;
}

/**
 * The dock.
 *
 * Every window-level control, stood up on the right edge in a floating capsule
 * inset from the window. Two clusters: the panel and search controls on top,
 * then the appearance and settings controls, then the one primary action at the
 * bottom where the hand rests. Reading up from the bottom edge — new goal,
 * settings, appearance, sound.
 *
 * The app name is not here. A single-window Mac app does not need to print its
 * own name in its chrome; the window title carries it, and the first line of
 * the page is the next action, which is what you actually came for.
 */
export const Dock: React.FC<DockProps> = ({
  onOpenPromptModal,
  onOpenSettings,
  onOpenCommandPalette,
  onToggleSidebar,
  isSidebarVisible,
  isMuted,
  onToggleMute,
  isDarkMode,
  onToggleDarkMode,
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
        onClick={onOpenSettings}
        title="Settings (⌘,)"
      >
        <Settings className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Settings</span>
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
