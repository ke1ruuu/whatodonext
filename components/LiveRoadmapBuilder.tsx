'use client';

import React from 'react';
import { Milestone } from '@/types';
import { Sparkles, Clock, Zap, CheckCircle2 } from 'lucide-react';

interface LiveRoadmapBuilderProps {
  thinkingMessage: string;
  phases: Milestone[];
  isComplete: boolean;
  goalTitle?: string;
}

export const LiveRoadmapBuilder: React.FC<LiveRoadmapBuilderProps> = ({
  thinkingMessage,
  phases,
  isComplete,
  goalTitle,
}) => {
  return (
    <div className="space-y-4 py-2">
      {/* Live AI Thinking Header */}
      <div className="p-4 rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] flex items-center gap-3">
        <div className="p-2 rounded-xl bg-black dark:bg-white text-white dark:text-black shrink-0">
          <Sparkles className={`w-4 h-4 ${!isComplete ? 'animate-spin' : ''}`} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="type-eyebrow text-[10px] uppercase font-semibold text-black/50 dark:text-white/50">
              {isComplete ? 'Roadmap Construction Complete' : 'AI Architect at Work'}
            </span>
            {phases.length > 0 && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 font-medium">
                {phases.length} Dynamic Phase{phases.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
          <p className="text-xs font-medium text-black/80 dark:text-white/80 mt-0.5 truncate animate-fade-in">
            {thinkingMessage || 'Analyzing ambition and structuring execution graph...'}
          </p>
        </div>
      </div>

      {/* Progressing Milestone Phases */}
      {phases.length > 0 && (
        <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
          {phases.map((milestone, mIdx) => (
            <div
              key={milestone.id || mIdx}
              className="p-3.5 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.08] animate-slide-left-fade space-y-2.5"
              style={{ animationDelay: `${mIdx * 80}ms` }}
            >
              {/* Phase Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/15 font-semibold">
                      Phase {mIdx + 1}
                    </span>
                    <h4 className="text-xs font-semibold text-black dark:text-white truncate">
                      {milestone.title.replace(/^Phase \d+:\s*/i, '')}
                    </h4>
                  </div>
                  {milestone.description && (
                    <p className="text-[11px] text-black/60 dark:text-white/60 mt-1 line-clamp-2">
                      {milestone.description}
                    </p>
                  )}
                </div>
              </div>

              {/* Tasks List */}
              {milestone.tasks && milestone.tasks.length > 0 && (
                <div className="space-y-1.5 pl-2 border-l-2 border-black/10 dark:border-white/10">
                  {milestone.tasks.map((task, tIdx) => (
                    <div
                      key={task.id || tIdx}
                      className="p-2 rounded-xl bg-white/60 dark:bg-black/40 border border-black/[0.04] dark:border-white/[0.06] flex items-center justify-between gap-2 animate-fade-in"
                    >
                      <div className="min-w-0 flex-1 flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-black/30 dark:text-white/30 shrink-0" />
                        <span className="text-xs text-black/90 dark:text-white/90 truncate font-medium">
                          {task.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 text-[10px]">
                        <span className="flex items-center gap-0.5 text-black/50 dark:text-white/50 px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/5">
                          <Clock className="w-3 h-3" />
                          <span>{task.estimatedMinutes}m</span>
                        </span>
                        <span
                          className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded font-medium capitalize ${
                            task.energyLevel === 'high'
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : task.energyLevel === 'medium'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          <Zap className="w-2.5 h-2.5" />
                          <span>{task.energyLevel}</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
