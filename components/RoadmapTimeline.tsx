'use client';

import React, { useState } from 'react';
import { ContextType, EnergyLevel, Milestone, TaskItem } from '@/types';
import { soundFX } from '@/lib/soundFX';
import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Wand2,
  Clock,
  Layers,
  CornerDownRight,
  Pencil,
  Check,
  X,
} from 'lucide-react';

interface RoadmapTimelineProps {
  milestones: Milestone[];
  activeTaskId: string | null;
  onToggleTask: (taskId: string) => void;
  onAddTask: (
    milestoneId: string,
    title: string,
    estimatedMinutes: number,
    energyLevel: EnergyLevel,
    context?: ContextType,
    description?: string
  ) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (taskId: string) => void;
  onBreakDownTask: (task: TaskItem) => void;
  onAddMilestone: (title: string, description?: string) => void;
  onEditMilestone: (milestoneId: string, updates: Partial<Milestone>) => void;
  onDeleteMilestone: (milestoneId: string) => void;
  onAddSubtask?: (parentTaskId: string, title: string, estimatedMinutes?: number) => void;
  onDeleteSubtask?: (parentTaskId: string, subtaskId: string) => void;
}

export const RoadmapTimeline: React.FC<RoadmapTimelineProps> = ({
  milestones,
  activeTaskId,
  onToggleTask,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onBreakDownTask,
  onAddMilestone,
  onEditMilestone,
  onDeleteMilestone,
  onAddSubtask,
  onDeleteSubtask,
}) => {
  const [collapsedMilestones, setCollapsedMilestones] = useState<Record<string, boolean>>({});
  
  // Add Task state
  const [addingToMilestoneId, setAddingToMilestoneId] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskMinutes, setNewTaskMinutes] = useState(15);
  const [newTaskEnergy, setNewTaskEnergy] = useState<EnergyLevel>('medium');
  const [newTaskContext, setNewTaskContext] = useState<ContextType>('quick_win');
  const [newTaskDesc, setNewTaskDesc] = useState('');

  // Add Milestone state
  const [isAddingMilestone, setIsAddingMilestone] = useState(false);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneDesc, setNewMilestoneDesc] = useState('');

  // Inline Edit Milestone state
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [editMTitle, setEditMTitle] = useState('');
  const [editMDesc, setEditMDesc] = useState('');

  // Add Subtask state
  const [addingSubtaskToId, setAddingSubtaskToId] = useState<string | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  const toggleCollapse = (milestoneId: string) => {
    soundFX.playClick();
    setCollapsedMilestones((prev) => ({
      ...prev,
      [milestoneId]: !prev[milestoneId],
    }));
  };

  const handleCreateTask = (milestoneId: string) => {
    if (!newTaskTitle.trim()) return;
    soundFX.playPop();
    onAddTask(
      milestoneId,
      newTaskTitle.trim(),
      newTaskMinutes,
      newTaskEnergy,
      newTaskContext,
      newTaskDesc.trim() || undefined
    );
    setNewTaskTitle('');
    setNewTaskDesc('');
    setAddingToMilestoneId(null);
  };

  const handleCreateMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMilestoneTitle.trim()) return;
    soundFX.playPop();
    onAddMilestone(newMilestoneTitle.trim(), newMilestoneDesc.trim() || undefined);
    setNewMilestoneTitle('');
    setNewMilestoneDesc('');
    setIsAddingMilestone(false);
  };

  const startEditMilestone = (m: Milestone) => {
    soundFX.playClick();
    setEditingMilestoneId(m.id);
    setEditMTitle(m.title);
    setEditMDesc(m.description || '');
  };

  const saveEditMilestone = (milestoneId: string) => {
    if (!editMTitle.trim()) return;
    soundFX.playPop();
    onEditMilestone(milestoneId, {
      title: editMTitle.trim(),
      description: editMDesc.trim() || undefined,
    });
    setEditingMilestoneId(null);
  };

  const handleCreateSubtask = (parentTaskId: string) => {
    if (!newSubtaskTitle.trim() || !onAddSubtask) return;
    soundFX.playPop();
    onAddSubtask(parentTaskId, newSubtaskTitle.trim(), 5);
    setNewSubtaskTitle('');
    setAddingSubtaskToId(null);
  };

  return (
    <div className="space-y-4">
      {/* Header with Title and Add Milestone button */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-black dark:text-white" />
          <h2 className="type-headline">
            Roadmap & Milestones
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono font-medium text-[var(--fg-tertiary)]">
            {milestones.length} {milestones.length === 1 ? 'Phase' : 'Phases'}
          </span>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              setIsAddingMilestone(true);
            }}
            className="btn btn-secondary btn-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Phase</span>
          </button>
        </div>
      </div>

      {/* Add Milestone Inline Form */}
      {isAddingMilestone && (
        <form
          onSubmit={handleCreateMilestone}
          className="card-base p-4 border-dashed space-y-3 animate-fade-in"
        >
          <div className="flex items-center justify-between">
            <span className="type-eyebrow">New Milestone Phase</span>
            <button
              type="button"
              onClick={() => setIsAddingMilestone(false)}
              className="btn-icon h-6 w-6"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="text"
            value={newMilestoneTitle}
            onChange={(e) => setNewMilestoneTitle(e.target.value)}
            placeholder="Milestone title (e.g. Phase 2: User Onboarding Flow)"
            autoFocus
            className="w-full text-sm bg-transparent border-b border-black/10 dark:border-white/10 pb-1.5 outline-none font-medium"
          />
          <input
            type="text"
            value={newMilestoneDesc}
            onChange={(e) => setNewMilestoneDesc(e.target.value)}
            placeholder="Milestone description or key objective (optional)"
            className="w-full text-xs bg-transparent outline-none text-[var(--fg-secondary)]"
          />
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsAddingMilestone(false)}
              className="btn btn-ghost btn-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!newMilestoneTitle.trim()}
              className="btn btn-primary btn-sm"
            >
              <Check className="w-3.5 h-3.5" />
              Create Phase
            </button>
          </div>
        </form>
      )}

      {/* Empty State when zero milestones */}
      {milestones.length === 0 && !isAddingMilestone && (
        <div className="card-base p-8 text-center space-y-3">
          <p className="type-body t-secondary">
            No milestones planned yet for this goal.
          </p>
          <button
            type="button"
            onClick={() => setIsAddingMilestone(true)}
            className="btn btn-primary btn-sm inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Milestone</span>
          </button>
        </div>
      )}

      {/* Milestones List */}
      <div className="space-y-3.5">
        {milestones.map((milestone, mIdx) => {
          const isCollapsed = !collapsedMilestones[milestone.id];
          const isEditingThisMilestone = editingMilestoneId === milestone.id;
          const totalMilestoneTasks = milestone.tasks.length;
          const completedMilestoneTasks = milestone.tasks.filter((t) => t.isCompleted).length;
          const isMilestoneFullyDone =
            totalMilestoneTasks > 0 && completedMilestoneTasks === totalMilestoneTasks;
          const milestonePct =
            totalMilestoneTasks === 0
              ? 0
              : Math.round((completedMilestoneTasks / totalMilestoneTasks) * 100);

          return (
            <div
              key={milestone.id}
              className={`card-base p-5 transition-all duration-300 ${
                isMilestoneFullyDone
                  ? 'border-[var(--separator-strong)]/30 bg-[var(--fg)]/[0.02] dark:bg-[var(--fg)]/[0.03]'
                  : ''
              }`}
            >
              {/* Milestone Card Header */}
              {isEditingThisMilestone ? (
                <div className="space-y-2 pb-2">
                  <input
                    type="text"
                    value={editMTitle}
                    onChange={(e) => setEditMTitle(e.target.value)}
                    placeholder="Milestone title"
                    autoFocus
                    className="w-full text-sm font-semibold bg-transparent border-b border-black/10 dark:border-white/10 pb-1 outline-none"
                  />
                  <input
                    type="text"
                    value={editMDesc}
                    onChange={(e) => setEditMDesc(e.target.value)}
                    placeholder="Description (optional)"
                    className="w-full text-xs bg-transparent outline-none text-[var(--fg-secondary)]"
                  />
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingMilestoneId(null)}
                      className="btn btn-ghost btn-sm"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => saveEditMilestone(milestone.id)}
                      className="btn btn-primary btn-sm"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div
                    onClick={() => toggleCollapse(milestone.id)}
                    className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer select-none"
                  >
                    <button
                      type="button"
                      className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-transform cursor-pointer"
                    >
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>

                    <div className="w-7 h-7 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] flex items-center justify-center font-mono text-xs font-bold text-zinc-800 dark:text-zinc-200 shrink-0">
                      {mIdx + 1}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3
                          className={`text-sm font-semibold truncate ${
                            isMilestoneFullyDone
                              ? 'text-[var(--fg)] dark:text-[var(--fg)] line-through opacity-80'
                              : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          {milestone.title}
                        </h3>
                        {isMilestoneFullyDone && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--fg)]/10 text-[var(--fg)] dark:text-[var(--fg)] font-bold uppercase tracking-wider">
                            Completed
                          </span>
                        )}
                      </div>
                      {milestone.description && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                          {milestone.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Milestone Progress Metric & Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono font-semibold text-zinc-500 dark:text-zinc-400">
                      {completedMilestoneTasks}/{totalMilestoneTasks}
                    </span>
                    <div className="w-12 sm:w-16 h-1.5 bg-black/[0.06] dark:bg-white/[0.08] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isMilestoneFullyDone
                            ? 'bg-black dark:bg-white'
                            : 'bg-black/60 dark:bg-white/60'
                        }`}
                        style={{ width: `${milestonePct}%` }}
                      />
                    </div>

                    {/* Milestone Edit & Delete buttons */}
                    <button
                      type="button"
                      onClick={() => startEditMilestone(milestone)}
                      className="btn-icon h-7 w-7 opacity-70 hover:opacity-100"
                      title="Edit milestone"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMilestone(milestone.id)}
                      className="btn-icon h-7 w-7 text-red-500 hover:text-red-600 opacity-70 hover:opacity-100"
                      title="Delete milestone"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Tasks List */}
              {isCollapsed && (
                <div className="mt-4 pt-3.5 border-t border-black/[0.05] dark:border-white/[0.06] space-y-2">
                  {milestone.tasks.map((task) => {
                    const isCurrentNext = task.id === activeTaskId;

                    return (
                      <div
                        key={task.id}
                        className={`group relative p-3 sm:p-3.5 rounded-xl transition-all duration-200 ${
                          isCurrentNext
                            ? 'bg-black/5 dark:bg-white/5 border border-black/20 dark:border-white/20 shadow-xs'
                            : task.isCompleted
                            ? 'bg-black/[0.02] dark:bg-white/[0.02] border border-transparent opacity-60'
                            : 'bg-black/[0.02] dark:bg-white/[0.03] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border border-transparent'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          {/* Checkbox and Title */}
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => {
                                soundFX.playClick();
                                onToggleTask(task.id);
                              }}
                              className="mt-0.5 text-black/40 dark:text-white/40 hover:text-black dark:hover:text-white transition-smooth shrink-0 cursor-pointer"
                            >
                              {task.isCompleted ? (
                                <CheckCircle2 className="w-5 h-5 text-[var(--fg)] fill-emerald-500/15" />
                              ) : (
                                <Circle className="w-5 h-5" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`text-xs sm:text-sm font-semibold ${
                                    task.isCompleted
                                      ? 'line-through text-black/40 dark:text-white/40'
                                      : isCurrentNext
                                      ? 'text-black dark:text-white font-bold'
                                      : 'text-zinc-800 dark:text-zinc-200'
                                  }`}
                                >
                                  {task.title}
                                </span>

                                {isCurrentNext && (
                                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-black dark:bg-white text-white dark:text-black shadow-xs animate-pop-in">
                                    Next Action
                                  </span>
                                )}
                              </div>

                              {task.description && (
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                                  {task.description}
                                </p>
                              )}

                              {/* Task Subtasks */}
                              {task.subtasks && task.subtasks.length > 0 && (
                                <div className="mt-2.5 pl-2 border-l-2 border-[var(--separator-strong)]/30 space-y-1.5">
                                  {task.subtasks.map((sub) => (
                                    <div
                                      key={sub.id}
                                      className="flex items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-300 group/sub"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            soundFX.playClick();
                                            onToggleTask(sub.id);
                                          }}
                                          className="cursor-pointer text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                                        >
                                          <CornerDownRight className="w-3 h-3 text-[var(--fg)] shrink-0" />
                                        </button>
                                        <span
                                          onClick={() => {
                                            soundFX.playClick();
                                            onToggleTask(sub.id);
                                          }}
                                          className={`cursor-pointer truncate ${
                                            sub.isCompleted ? 'line-through text-zinc-400' : 'font-medium'
                                          }`}
                                        >
                                          {sub.title} ({sub.estimatedMinutes}m)
                                        </span>
                                      </div>
                                      {onDeleteSubtask && (
                                        <button
                                          type="button"
                                          onClick={() => onDeleteSubtask(task.id, sub.id)}
                                          className="opacity-0 group-hover/sub:opacity-100 btn-icon h-5 w-5 text-red-500"
                                          title="Delete step"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Add Subtask Input */}
                              {addingSubtaskToId === task.id && (
                                <div className="mt-2 flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={newSubtaskTitle}
                                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleCreateSubtask(task.id);
                                      if (e.key === 'Escape') setAddingSubtaskToId(null);
                                    }}
                                    placeholder="Add sub-step..."
                                    autoFocus
                                    className="text-xs p-1.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] border border-black/10 dark:border-white/10 outline-none flex-1 font-medium"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleCreateSubtask(task.id)}
                                    className="btn btn-primary btn-xs"
                                  >
                                    Add
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAddingSubtaskToId(null)}
                                    className="btn btn-ghost btn-xs"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Right Meta & Actions */}
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="hidden sm:flex items-center gap-1 text-[11px] font-mono font-semibold text-zinc-400 px-2 py-0.5 rounded-lg bg-black/[0.03] dark:bg-white/[0.05]">
                              <Clock className="w-3 h-3" />
                              {task.estimatedMinutes}m
                            </span>

                            {/* Add Step Button */}
                            {onAddSubtask && addingSubtaskToId !== task.id && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundFX.playClick();
                                  setAddingSubtaskToId(task.id);
                                }}
                                title="Add sub-step"
                                className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-opacity cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* Break down magic wand if not completed */}
                            {!task.isCompleted && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundFX.playPop();
                                  onBreakDownTask(task);
                                }}
                                title="Split into 3 micro-steps"
                                className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-[var(--fg)] dark:text-[var(--fg)] hover:bg-[var(--fg)]/10 transition-opacity cursor-pointer"
                              >
                                <Wand2 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* Edit Task */}
                            <button
                              type="button"
                              onClick={() => {
                                soundFX.playClick();
                                onEditTask(task);
                              }}
                              title="Edit action"
                              className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-all cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            {/* Delete Task */}
                            <button
                              type="button"
                              onClick={() => {
                                soundFX.playClick();
                                onDeleteTask(task.id);
                              }}
                              title="Delete task"
                              className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-zinc-400 hover:text-red-500 transition-all cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Add Action Row */}
                  {addingToMilestoneId === milestone.id ? (
                    <div className="p-3.5 rounded-xl bg-white dark:bg-black/80 border border-black/20 dark:border-white/20 shadow-sm space-y-3">
                      <input
                        type="text"
                        value={newTaskTitle}
                        onChange={(e) => setNewTaskTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) handleCreateTask(milestone.id);
                          if (e.key === 'Escape') setAddingToMilestoneId(null);
                        }}
                        placeholder="Action title (e.g. Write integration test suite)"
                        autoFocus
                        className="w-full text-xs sm:text-sm bg-transparent outline-none text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 font-medium"
                      />
                      <input
                        type="text"
                        value={newTaskDesc}
                        onChange={(e) => setNewTaskDesc(e.target.value)}
                        placeholder="Description or notes (optional)"
                        className="w-full text-xs bg-transparent outline-none text-zinc-600 dark:text-zinc-400"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <select
                            value={newTaskMinutes}
                            onChange={(e) => setNewTaskMinutes(Number(e.target.value))}
                            className="text-xs bg-black/[0.04] dark:bg-white/[0.06] rounded-lg px-2.5 py-1 outline-none text-zinc-700 dark:text-zinc-300 font-semibold"
                          >
                            <option value={5}>5 mins</option>
                            <option value={15}>15 mins</option>
                            <option value={30}>30 mins</option>
                            <option value={45}>45 mins</option>
                            <option value={60}>60 mins</option>
                          </select>

                          <select
                            value={newTaskEnergy}
                            onChange={(e) => setNewTaskEnergy(e.target.value as EnergyLevel)}
                            className="text-xs bg-black/[0.04] dark:bg-white/[0.06] rounded-lg px-2.5 py-1 outline-none text-zinc-700 dark:text-zinc-300 font-semibold"
                          >
                            <option value="low">Low Energy</option>
                            <option value="medium">Medium Energy</option>
                            <option value="high">High Energy</option>
                          </select>

                          <select
                            value={newTaskContext}
                            onChange={(e) => setNewTaskContext(e.target.value as ContextType)}
                            className="text-xs bg-black/[0.04] dark:bg-white/[0.06] rounded-lg px-2.5 py-1 outline-none text-zinc-700 dark:text-zinc-300 font-semibold"
                          >
                            <option value="quick_win">Quick Win</option>
                            <option value="deep_work">Deep Work</option>
                            <option value="creative">Creative</option>
                            <option value="admin">Admin</option>
                            <option value="research">Research</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAddingToMilestoneId(null)}
                            className="px-3 py-1 text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCreateTask(milestone.id)}
                            className="px-3.5 py-1.5 rounded-xl bg-black hover:bg-black/90 dark:bg-white dark:hover:bg-white/90 text-white dark:text-black text-xs font-semibold shadow-xs cursor-pointer transition-smooth active-scale"
                          >
                            Add Action
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setAddingToMilestoneId(milestone.id);
                      }}
                      className="w-full py-2 px-3 rounded-xl border border-dashed border-black/[0.12] dark:border-white/[0.12] hover:border-black/30 dark:hover:border-white/30 text-xs font-semibold text-black/60 dark:text-white/60 hover:text-black dark:hover:text-white flex items-center justify-center gap-1.5 transition-smooth cursor-pointer animate-fade-in"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Action to this Phase</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
