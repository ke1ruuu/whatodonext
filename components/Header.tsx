'use client';

import React from 'react';
import { Goal } from '@/types';
import Link from 'next/link';
import { SignedIn, SignedOut, UserButton } from '@clerk/nextjs';
import { type Origin, originOf } from '@/lib/themeTransition';
import {
  PanelLeft,
  Search,
  Plus,
  BarChart3,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  Flame,
  User,
} from 'lucide-react';

interface HeaderProps {
  activeGoal: Goal | null;
  allGoals: Goal[];
  onSelectGoal: (goalId: string) => void;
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
 * The window toolbar. 52px, one hairline, sticky. Icon buttons at the macOS
 * toolbar size, and the search affordance shown as its own shortcut so the
 * keyboard path is discoverable without a tour.
 */
export const Header: React.FC<HeaderProps> = ({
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
    <header
      className="hairline sticky top-0 z-20 flex h-13 items-center gap-2 px-3 sm:px-4"
      style={{ height: '3.25rem', background: 'var(--bg)' }}
    >
      {/* The sidebar toggle belongs at every width — on a Mac especially,
          where putting the sidebar away is how you get room to think.
          Unpressed = hidden, matching the platform's own panel buttons. */}
      <button
        type="button"
        className="btn-icon"
        onClick={onToggleSidebar}
        aria-expanded={isSidebarVisible}
        aria-pressed={isSidebarVisible}
        title={isSidebarVisible ? 'Hide goals (⌘\\)' : 'Show goals (⌘\\)'}
      >
        <PanelLeft className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">{isSidebarVisible ? 'Hide goals' : 'Show goals'}</span>
      </button>

      <span className="type-title mr-1 hidden truncate sm:block">
        What To Do Next
      </span>

      {streakDays > 0 && (
        <span className="tag" title={`${streakDays}-day streak`}>
          <Flame className="h-3 w-3" aria-hidden="true" />
          <span className="type-num">{streakDays}</span>
          <span className="sr-only">day streak</span>
        </span>
      )}

      <div className="flex-1" />

      {/* Search, shown with its own shortcut so the keyboard path is visible. */}
      <button
        type="button"
        onClick={onOpenCommandPalette}
        className="btn btn-secondary btn-sm t-secondary hidden items-center gap-2 sm:inline-flex"
        title="Search and commands"
      >
        <Search className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Search</span>
        <span className="kbd ml-1">⌘K</span>
      </button>

      <button
        type="button"
        className="btn-icon sm:hidden"
        onClick={onOpenCommandPalette}
        title="Search and commands"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Search and commands</span>
      </button>

      <div
        className="mx-1 hidden h-5 w-px sm:block"
        style={{ background: 'var(--separator)' }}
        aria-hidden="true"
      />

      <button
        type="button"
        className="btn-icon"
        onClick={onOpenStatsModal}
        title="Progress"
      >
        <BarChart3 className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Progress</span>
      </button>

      <button
        type="button"
        className="btn-icon"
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
        className="btn-icon"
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
          {isDarkMode ? 'Switch to light appearance' : 'Switch to dark appearance'}
        </span>
      </button>

      {/* Clerk Authentication Affordances */}
      <SignedOut>
        <div className="flex items-center gap-1.5">
          <Link
            href="/sign-in"
            className="btn btn-secondary btn-sm flex items-center gap-1.5"
            title="Sign in"
          >
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign in</span>
          </Link>
          <Link
            href="/sign-up"
            className="btn btn-secondary btn-sm hidden xs:inline-flex"
            title="Sign up"
          >
            <span>Sign up</span>
          </Link>
        </div>
      </SignedOut>

      <SignedIn>
        <div className="flex items-center ml-1">
          <UserButton
            appearance={{
              elements: {
                avatarBox: 'w-7 h-7 rounded-full border border-black/10 dark:border-white/20',
              },
            }}
          />
        </div>
      </SignedIn>

      <button
        type="button"
        className="btn btn-primary btn-sm ml-1"
        onClick={onOpenPromptModal}
        title="New goal (⌘N)"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">New goal</span>
        <span className="sr-only sm:hidden">New goal</span>
      </button>
    </header>
  );
};
