'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useClerk, useUser } from '@clerk/nextjs';
import {
  Download,
  LogIn,
  LogOut,
  Moon,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Goal } from '@/types';
import { CategoryIcon } from '@/components/CategoryIcon';
import { calculateGoalProgress } from '@/lib/goalProgress';
import { type Origin, originOf } from '@/lib/themeTransition';

interface SpaceRailProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  goals: Goal[];
  activeGoalId: string | null;
  onSelectGoal: (goalId: string) => void;
  onEditGoal: (goal: Goal) => void;
  onDeleteGoal: (goalId: string) => void;
  onNewGoal: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  isDarkMode: boolean;
  /** Given the centre of the switch, so the appearance can sweep out of it. */
  onToggleDarkMode: (origin?: Origin | null) => void;
  onExportData: () => void;
  onImportData: (jsonStr: string) => void;
  onLogout: () => void;
}

/** First letter of the name, for the avatar. Falls back to a dash, never blank. */
function initial(name: string): string {
  const ch = name.trim().charAt(0);
  return ch ? ch.toUpperCase() : '—';
}

/**
 * The window's one side: goals and tools in a single rail.
 *
 * There used to be two things on the left — a floating dock of tools and a
 * drawer of goals that slid out over it, hiding the button that had opened
 * it. They are one object now. Closed, the rail is a column of tiles standing
 * on the window ground beside the canvas sheet: every goal as its category
 * icon with a one-line meter, the new-goal button, then the window's tools
 * and you. Open (⌘\), the same column widens into a raised panel over the
 * sheet and every tile gains its name, so nothing moves under the pointer —
 * the icon you were looking at is where it was, now with words beside it.
 */
export function SpaceRail({
  open,
  onToggle,
  onClose,
  goals,
  activeGoalId,
  onSelectGoal,
  onEditGoal,
  onDeleteGoal,
  onNewGoal,
  onOpenCommandPalette,
  onOpenSettings,
  isMuted,
  onToggleMute,
  isDarkMode,
  onToggleDarkMode,
  onExportData,
  onImportData,
  onLogout,
}: SpaceRailProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user, isLoaded, isSignedIn } = useUser();
  const { openUserProfile } = useClerk();
  /** The goal whose delete is being confirmed, in its own row. */
  const [confirming, setConfirming] = useState<string | null>(null);
  if (!open && confirming) setConfirming(null);

  const displayName = user?.fullName || user?.username || user?.firstName || 'Account';
  const email = user?.primaryEmailAddress?.emailAddress ?? '';

  // Esc puts the open rail away, and only then: closed, Esc belongs to the canvas.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (confirming) setConfirming(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, confirming, onClose]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onImportData(String(reader.result ?? ''));
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <>
      {open && (
        <button
          type="button"
          className="wr-catch"
          onClick={onClose}
          aria-label="Put the goals away"
          tabIndex={-1}
        />
      )}

      <nav className="wr" data-open={open || undefined} aria-label="Goals and tools">
        <div className="wr-in">
          <div className="wr-head">
            <button
              type="button"
              className="wr-row"
              onClick={onToggle}
              aria-expanded={open}
              title={open ? 'Put the goals away (⌘\\)' : 'Show goal names (⌘\\)'}
            >
              <span className="wr-tile">
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="wr-label wr-title">Goals</span>
              <span className="wr-aside wr-count" aria-label={`${goals.length} goals`}>
                {goals.length}
              </span>
            </button>
          </div>

          <ul className="wr-goals" aria-label="Goals">
            {goals.map((goal) => {
              const progress = calculateGoalProgress(goal);
              const active = goal.id === activeGoalId;
              if (confirming === goal.id) {
                return (
                  <li key={goal.id} className="wr-confirm" role="group" aria-label={`Delete ${goal.title}?`}>
                    <p className="wr-confirm-text">
                      Delete <strong>{goal.title}</strong> and everything in it?
                    </p>
                    <div className="wr-confirm-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(null)} autoFocus>
                        Keep it
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm wr-danger"
                        onClick={() => {
                          setConfirming(null);
                          onDeleteGoal(goal.id);
                        }}
                      >
                        Delete it
                      </button>
                    </div>
                  </li>
                );
              }
              return (
                <li key={goal.id} className="wr-goal">
                  <button
                    type="button"
                    className="wr-row"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      onSelectGoal(goal.id);
                      if (open) onClose();
                    }}
                    title={open ? undefined : `${goal.title} · ${progress.percentage}%`}
                  >
                    <span className="wr-tile wr-goal-tile">
                      <CategoryIcon category={goal.category} className="h-4 w-4" aria-hidden="true" />
                      <span className="wr-meter" aria-hidden="true">
                        <span style={{ width: `${progress.percentage}%` }} />
                      </span>
                    </span>
                    <span className="wr-label wr-goal-text">
                      <span className="wr-goal-title">{goal.title}</span>
                      <span className="wr-goal-sub">
                        {progress.completedTasks} of {progress.totalTasks} done
                      </span>
                    </span>
                    <span className="wr-aside wr-pct">{progress.percentage}%</span>
                  </button>
                  {open && (
                    <span className="wr-goal-tools">
                      <button
                        type="button"
                        className="btn-icon h-7 w-7"
                        onClick={() => onEditGoal(goal)}
                        title={`Edit ${goal.title}`}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="sr-only">Edit {goal.title}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-icon h-7 w-7 wr-delete"
                        onClick={() => setConfirming(goal.id)}
                        title={`Delete ${goal.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="sr-only">Delete {goal.title}</span>
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
            <li>
              <button type="button" className="wr-row wr-new" onClick={onNewGoal} title="New goal (⌘N)">
                <span className="wr-tile">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="wr-label">New goal</span>
                <span className="wr-aside">
                  <span className="kbd">⌘</span>
                  <span className="kbd">N</span>
                </span>
              </button>
            </li>
          </ul>

          <div className="wr-tools" role="toolbar" aria-orientation="vertical" aria-label="Window">
            <button type="button" className="wr-row" onClick={onOpenCommandPalette} title="Search and commands (⌘K)">
              <span className="wr-tile">
                <Search className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="wr-label">Search</span>
              <span className="wr-aside">
                <span className="kbd">⌘</span>
                <span className="kbd">K</span>
              </span>
            </button>
            <button
              type="button"
              className="wr-row"
              onClick={onToggleMute}
              aria-pressed={!isMuted}
              title={isMuted ? 'Turn sounds on' : 'Turn sounds off'}
            >
              <span className="wr-tile">
                {isMuted ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </span>
              <span className="wr-label">Sounds</span>
              <span className="wr-aside wr-state">{isMuted ? 'Off' : 'On'}</span>
            </button>
            <button
              type="button"
              className="wr-row"
              onClick={(event) => onToggleDarkMode(originOf(event.currentTarget.querySelector('.wr-tile')))}
              data-theme-toggle
              title={isDarkMode ? 'Switch to light' : 'Switch to dark'}
            >
              <span className="wr-tile">
                <span key={isDarkMode ? 'sun' : 'moon'} className="theme-icon-swap">
                  {isDarkMode ? (
                    <Sun className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
              </span>
              <span className="wr-label">Appearance</span>
              <span className="wr-aside wr-state">{isDarkMode ? 'Dark' : 'Light'}</span>
            </button>
            <button type="button" className="wr-row" onClick={onOpenSettings} title="Settings (⌘,)">
              <span className="wr-tile">
                <Settings className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="wr-label">Settings</span>
              <span className="wr-aside">
                <span className="kbd">⌘</span>
                <span className="kbd">,</span>
              </span>
            </button>
          </div>

          {/* Backups only make sense with the names showing. */}
          <div className="wr-data" aria-hidden={!open || undefined} inert={!open || undefined}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onExportData}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFile}
              className="sr-only"
              aria-label="Import goals from a JSON backup"
            />
          </div>

          {/* Identity at the foot, read from Clerk: the row opens the real
              account sheet, the button beside it ends the real session. */}
          <div className="wr-foot">
            {!isLoaded ? (
              <div className="wr-row" aria-hidden="true">
                <span className="wr-tile">
                  <span className="avatar skeleton" />
                </span>
              </div>
            ) : isSignedIn ? (
              <>
                <button
                  type="button"
                  className="wr-row"
                  onClick={() => openUserProfile()}
                  title={open ? 'Account' : displayName}
                >
                  <span className="wr-tile">
                    {user?.imageUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={user.imageUrl} alt="" className="avatar" width={28} height={28} />
                    ) : (
                      <span className="avatar" aria-hidden="true">
                        {initial(displayName)}
                      </span>
                    )}
                  </span>
                  <span className="wr-label wr-goal-text">
                    <span className="wr-goal-title">{displayName}</span>
                    {email && <span className="wr-goal-sub">{email}</span>}
                  </span>
                </button>
                {open && (
                  <button type="button" className="btn-icon wr-logout" onClick={onLogout} title="Log out">
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Log out</span>
                  </button>
                )}
              </>
            ) : (
              <Link href="/sign-in" className="wr-row" title="Sign in">
                <span className="wr-tile">
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="wr-label">Sign in</span>
              </Link>
            )}
          </div>
        </div>
      </nav>
    </>
  );
}
