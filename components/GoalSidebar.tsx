'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import { useClerk, useUser } from '@clerk/nextjs';
import { Goal } from '@/types';
import { CategoryIcon } from '@/components/CategoryIcon';
import { calculateGoalProgress } from '@/lib/goalProgress';
import {
  Plus,
  Trash2,
  Pencil,
  Download,
  Upload,
  X,
  LogIn,
  LogOut,
} from 'lucide-react';

/** First letter of the name, for the avatar. Falls back to a dash, never blank. */
function initial(name: string): string {
  const ch = name.trim().charAt(0);
  return ch ? ch.toUpperCase() : '—';
}

interface GoalSidebarProps {
  /** The overlay sheet. Below 1024px in `rail` mode; at every width in `overlay`. */
  isOpen: boolean;
  /** The persistent rail, 1024px and up. Put away, it collapses to nothing. */
  isRailOpen?: boolean;
  /**
   * `rail` is the two-column shell: a real column from 1024px up.
   * `overlay` is for surfaces that own the whole viewport — the canvas draws to
   * `inset: 0`, so a column laid out beside it ends up underneath it.
   */
  variant?: 'rail' | 'overlay';
  onClose: () => void;
  goals: Goal[];
  activeGoalId: string | null;
  onSelectGoal: (goalId: string) => void;
  onEditGoal: (goal: Goal) => void;
  onDeleteGoal: (goalId: string) => void;
  onOpenPromptModal: () => void;
  onExportData: () => void;
  onImportData: (jsonStr: string) => void;
  onLogout: () => void;
}

/**
 * The source list. A recessed macOS sidebar: a real column from 1024px up
 * that can be put away with ⌘\, an overlay sheet below that. Each goal is a
 * row with its icon, title, and a one-line meter — the only progress
 * indicator in the app, and it is a line, not a ring.
 */
export const GoalSidebar: React.FC<GoalSidebarProps> = ({
  isOpen,
  isRailOpen = false,
  variant = 'rail',
  onClose,
  goals,
  activeGoalId,
  onSelectGoal,
  onEditGoal,
  onDeleteGoal,
  onOpenPromptModal,
  onExportData,
  onImportData,
  onLogout,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user, isLoaded, isSignedIn } = useUser();
  const { openUserProfile } = useClerk();

  const displayName =
    user?.fullName || user?.username || user?.firstName || 'Account';
  const email = user?.primaryEmailAddress?.emailAddress ?? '';

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onImportData(String(reader.result ?? ''));
    reader.readAsText(file);
    e.target.value = '';
  };

  const body = (
    <>
      <div className="hairline flex items-center justify-between px-3.5 py-2.5">
        <h2 className="type-eyebrow text-[11px] font-semibold tracking-wider uppercase opacity-60">Goals</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn-icon h-7 w-7"
            onClick={onOpenPromptModal}
            title="New goal"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">New goal</span>
          </button>
          <button
            type="button"
            className="btn-icon h-7 w-7"
            onClick={onClose}
            title="Close sidebar"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Close sidebar</span>
          </button>
        </div>
      </div>

      <nav aria-label="Goals" className="flex-1 overflow-y-auto px-2 py-1.5">
        {goals.length === 0 ? (
          <p className="type-label px-2 py-3 text-xs opacity-60">
            No goals yet. Add one to get started.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {goals.map((goal) => {
              const progress = calculateGoalProgress(goal);
              const isActive = goal.id === activeGoalId;
              return (
                <li key={goal.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectGoal(goal.id);
                      if (window.innerWidth < 1024) {
                        onClose();
                      }
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-smooth cursor-pointer ${
                      isActive
                        ? 'bg-black/[0.08] dark:bg-white/[0.12] text-black dark:text-white font-medium shadow-2xs'
                        : 'text-black/70 dark:text-white/70 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-black dark:hover:text-white'
                    }`}
                    aria-current={isActive ? 'true' : undefined}
                  >
                    <CategoryIcon
                      category={goal.category}
                      className={`h-3.5 w-3.5 shrink-0 transition-transform group-hover:scale-105 ${
                        isActive ? 'opacity-100' : 'opacity-60'
                      }`}
                    />
                    <span className="min-w-0 flex-1 truncate text-xs">
                      {goal.title}
                    </span>

                    {/* Progress percentage pill */}
                    <span
                      className={`text-[10px] font-mono shrink-0 transition-opacity group-hover:opacity-0 ${
                        isActive
                          ? 'opacity-80'
                          : 'opacity-40'
                      }`}
                    >
                      {progress.percentage}%
                    </span>
                  </button>

                  {/* Actions on hover */}
                  <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-0 transition-opacity pointer-events-none group-hover:pointer-events-auto group-hover:opacity-100 focus-within:opacity-100 focus-within:pointer-events-auto bg-transparent">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditGoal(goal);
                      }}
                      className="btn-icon h-6 w-6 rounded-md hover:bg-black/10 dark:hover:bg-white/10"
                      title={`Edit ${goal.title}`}
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      <span className="sr-only">Edit {goal.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteGoal(goal.id);
                      }}
                      className="btn-icon h-6 w-6 rounded-md text-red-500/80 hover:text-red-600 hover:bg-red-500/10"
                      title={`Delete ${goal.title}`}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span className="sr-only">Delete {goal.title}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <div className="hairline-t flex items-center gap-1 p-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onExportData}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => fileInputRef.current?.click()}
        >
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

      {/* Identity sits at the foot of the source list, the way it does in every
          Mac app that has one. Clerk owns who you are, so this row reads from
          it rather than keeping a second name of its own: the row opens the
          real account sheet, and the button beside it ends the real session. */}
      <div className="hairline-t flex items-center gap-1 p-2">
        {!isLoaded ? (
          /* A placeholder shaped like the row it is standing in for, rather
             than the word "Loading". The row is about to be an avatar and a
             name; showing that silhouette is quieter than narrating it, and
             it does not shift the layout when the real thing arrives. */
          <div className="row min-w-0 flex-1" aria-hidden="true">
            <span className="avatar skeleton" />
            <span className="skeleton skeleton-line" style={{ width: '7.5rem' }} />
          </div>
        ) : isSignedIn ? (
          <>
            <button
              type="button"
              className="row min-w-0 flex-1 text-left"
              onClick={() => openUserProfile()}
              title="Account"
            >
              {user?.imageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={user.imageUrl}
                  alt=""
                  className="avatar"
                  width={28}
                  height={28}
                />
              ) : (
                <span className="avatar" aria-hidden="true">
                  {initial(displayName)}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="type-body block truncate font-medium">
                  {displayName}
                </span>
                {email && (
                  <span className="type-label t-tertiary block truncate">
                    {email}
                  </span>
                )}
              </span>
            </button>

            <button
              type="button"
              className="btn-icon shrink-0"
              onClick={onLogout}
              title="Log out"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Log out</span>
            </button>
          </>
        ) : (
          <Link href="/sign-in" className="btn btn-secondary btn-sm w-full">
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            Sign in
          </Link>
        )}
      </div>
    </>
  );

  const overlay = variant === 'overlay';

  return (
    <>
      {/* From 1024px up: a real grid column. Closing it narrows the column to
          zero while the contents keep their own width and get clipped, so
          nothing inside reflows on the way out. `inert` takes the closed rail
          out of the tab order — an invisible sidebar you can still tab into
          is worse than no sidebar. */}
      {!overlay && (
        <aside
          className="rail hidden lg:block"
          aria-label="Goals"
          aria-hidden={!isRailOpen || undefined}
          inert={!isRailOpen || undefined}
        >
          <div className="rail-inner">{body}</div>
        </aside>
      )}

      {/* The sheet: below 1024px in rail mode, at every width in overlay mode. */}
      {isOpen && (
        <div className={`fixed inset-0 z-40 p-3 flex${overlay ? '' : ' lg:hidden'}`}>
          <button
            type="button"
            className="scrim animate-fade-in"
            onClick={onClose}
            aria-label="Close goals"
          />
          <aside
            className="sunken animate-slide-left-fade relative z-10 my-auto flex flex-col rounded-2xl border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
            style={{
              width: 'min(var(--rail), 84vw)',
              height: 'calc(100dvh - 1.5rem)',
              maxHeight: 'calc(100dvh - 1.5rem)',
            }}
            aria-label="Goals"
          >
            {body}
          </aside>
        </div>
      )}
    </>
  );
};
