'use client';

import React, { useEffect } from 'react';
import { UserStats, Goal } from '@/types';
import { soundFX } from '@/lib/soundFX';
import {
  X,
  Flame,
  CheckCircle2,
  Clock,
  Activity,
  Sparkles,
} from 'lucide-react';

interface StatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: UserStats;
  goals: Goal[];
}

export const StatsModal: React.FC<StatsModalProps> = ({
  isOpen,
  onClose,
  stats,
  goals,
}) => {
  if (!isOpen) return null;

  const totalGoals = goals.length;
  let totalTasks = 0;
  let completedTasks = 0;

  goals.forEach((g) => {
    g.milestones?.forEach((m) => {
      m.tasks?.forEach((t) => {
        totalTasks++;
        if (t.isCompleted) completedTasks++;
        if (t.subtasks) {
          t.subtasks.forEach((sub) => {
            totalTasks++;
            if (sub.isCompleted) completedTasks++;
          });
        }
      });
    });
  });

  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  // Escape closes the sheet — the platform expectation for a dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="scrim animate-fade-in z-50 flex items-center justify-center p-4 sm:p-6" role="dialog" aria-modal="true" aria-label="Progress">
      <div className="glass-modal animate-entrance relative w-full max-w-lg space-y-6 p-6 sm:p-8">
        {/* Close button */}
        <button
          onClick={() => {
            soundFX.playClick();
            onClose();
          }}
          className="btn-icon absolute right-4 top-4"
          title="Close (esc)"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-black dark:bg-white text-white dark:text-black flex items-center justify-center shadow-xs">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display type-headline font-bold text-black dark:text-white">
              Activity & Momentum
            </h2>
            <p className="type-body text-xs text-black/70 dark:text-white/70 mt-0.5 font-medium">
              Track your daily focus velocity and execution streak.
            </p>
          </div>
        </div>

        {/* 3 Metric Cards */}
        <div className="grid grid-cols-3 gap-3">
          {/* Card 1: Completed Tasks */}
          <div className="p-4 rounded-2xl bg-black/5 dark:bg-white/10 border border-black/10 dark:border-white/15 flex flex-col items-center text-center">
            <CheckCircle2 className="w-5 h-5 text-black dark:text-white mb-1.5" />
            <span className="font-display text-2xl sm:text-3xl font-bold text-black dark:text-white">
              {stats.completedTasksCount}
            </span>
            <span className="text-[11px] font-mono font-bold text-black dark:text-white uppercase mt-0.5">
              Actions
            </span>
          </div>

          {/* Card 2: Focus Minutes */}
          <div className="p-4 rounded-2xl bg-black/5 dark:bg-white/10 border border-black/10 dark:border-white/15 flex flex-col items-center text-center">
            <Clock className="w-5 h-5 text-black dark:text-white mb-1.5" />
            <span className="font-display text-2xl sm:text-3xl font-bold text-black dark:text-white">
              {stats.totalFocusMinutes}m
            </span>
            <span className="text-[11px] font-mono font-bold text-black dark:text-white uppercase mt-0.5">
              Deep Focus
            </span>
          </div>

          {/* Card 3: Daily Streak */}
          <div className="p-4 rounded-2xl bg-black/5 dark:bg-white/10 border border-black/10 dark:border-white/15 flex flex-col items-center text-center">
            <Flame className="w-5 h-5 text-black dark:text-white mb-1.5 fill-current" />
            <span className="font-display text-2xl sm:text-3xl font-bold text-black dark:text-white">
              {stats.streakDays}d
            </span>
            <span className="text-[11px] font-mono font-bold text-black dark:text-white uppercase mt-0.5">
              Streak
            </span>
          </div>
        </div>

        {/* Overall Completion Velocity */}
        <div className="p-4 rounded-2xl bg-black/5 dark:bg-white/10 border border-black/10 dark:border-white/15 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-black dark:text-white">
              Active Goals Execution Velocity
            </span>
            <span className="font-mono font-bold text-black dark:text-white">
              {completionPct}% Complete
            </span>
          </div>
          <div className="w-full h-2 bg-black/10 dark:bg-white/15 rounded-full overflow-hidden">
            <div
              className="h-full bg-black dark:bg-white rounded-full transition-all duration-700"
              style={{ width: `${completionPct}%` }}
            />
          </div>
          <p className="text-[11px] text-black/70 dark:text-white/70 font-medium">
            {completedTasks} completed out of {totalTasks} planned actions across {totalGoals} active goals.
          </p>
        </div>

        {/* Strategy Tip */}
        <div className="p-3.5 rounded-2xl bg-black/5 dark:bg-white/10 border border-black/10 dark:border-white/15 text-xs text-black dark:text-white flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-black dark:text-white shrink-0" />
          <span className="leading-relaxed font-medium">
            <strong>Momentum Strategy:</strong> Whenever an action feels overwhelming, use the <strong>Break Down</strong> magic wand to partition it into 5-minute steps.
          </span>
        </div>

        {/* Done Button */}
        <div className="pt-2 flex justify-end">
          <button
            onClick={() => {
              soundFX.playClick();
              onClose();
            }}
            className="btn btn-primary btn-sm w-full"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

