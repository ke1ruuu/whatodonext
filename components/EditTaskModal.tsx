'use client';

import React, { useState, useEffect } from 'react';
import { ContextType, EnergyLevel, TaskItem } from '@/types';
import { soundFX } from '@/lib/soundFX';
import { X, Check, Clock, Zap, Target } from 'lucide-react';

interface EditTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: TaskItem | null;
  onUpdateTask: (taskId: string, updates: Partial<TaskItem>) => void;
}

export const EditTaskModal: React.FC<EditTaskModalProps> = ({
  isOpen,
  onClose,
  task,
  onUpdateTask,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(15);
  const [energyLevel, setEnergyLevel] = useState<EnergyLevel>('medium');
  const [context, setContext] = useState<ContextType>('quick_win');

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description || '');
      setEstimatedMinutes(task.estimatedMinutes || 15);
      setEnergyLevel(task.energyLevel || 'medium');
      setContext(task.context || 'quick_win');
    }
  }, [task, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !task) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    soundFX.playPop();
    onUpdateTask(task.id, {
      title: title.trim(),
      description: description.trim() || undefined,
      estimatedMinutes,
      energyLevel,
      context,
    });
    onClose();
  };

  const DURATION_OPTIONS = [5, 10, 15, 25, 30, 45, 60, 90];
  const ENERGY_OPTIONS: { id: EnergyLevel; label: string }[] = [
    { id: 'low', label: 'Low Energy' },
    { id: 'medium', label: 'Medium Energy' },
    { id: 'high', label: 'High Energy' },
  ];
  const CONTEXT_OPTIONS: { id: ContextType; label: string }[] = [
    { id: 'quick_win', label: 'Quick Win' },
    { id: 'deep_work', label: 'Deep Work' },
    { id: 'creative', label: 'Creative' },
    { id: 'admin', label: 'Admin' },
    { id: 'research', label: 'Research' },
  ];

  return (
    <div
      className="scrim animate-fade-in z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Action"
    >
      <div className="glass-modal sheet-split animate-entrance relative w-full max-w-lg">
        {/* Header */}
        <div className="hairline flex shrink-0 items-start justify-between px-6 pb-4 pt-6">
          <div>
            <h2 className="type-title">Edit Action</h2>
            <p className="type-label mt-1">
              Adjust action parameters, duration, and energy requirement.
            </p>
          </div>
          <button
            onClick={() => {
              soundFX.playClick();
              onClose();
            }}
            className="btn-icon"
            title="Close (esc)"
          >
            <X className="w-4 h-4" />
            <span className="sr-only">Close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="sheet-body space-y-4 px-6 py-5">
            {/* Title */}
            <div>
              <label className="type-eyebrow mb-1.5 block">Action Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What needs to be done?"
                autoFocus
                className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 font-medium"
              />
            </div>

            {/* Description */}
            <div>
              <label className="type-eyebrow mb-1.5 block">Description / Notes</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Additional instructions or notes..."
                rows={2}
                className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 font-medium resize-none"
              />
            </div>

            {/* Duration and Energy */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="type-eyebrow mb-1.5 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Estimated Duration</span>
                </label>
                <select
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white outline-none font-medium"
                >
                  {DURATION_OPTIONS.map((min) => (
                    <option key={min} value={min}>
                      {min} minutes
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="type-eyebrow mb-1.5 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  <span>Energy Level</span>
                </label>
                <select
                  value={energyLevel}
                  onChange={(e) => setEnergyLevel(e.target.value as EnergyLevel)}
                  className="w-full p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white outline-none font-medium"
                >
                  {ENERGY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Context Type */}
            <div>
              <label className="type-eyebrow mb-1.5 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5" />
                <span>Context Focus</span>
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {CONTEXT_OPTIONS.map((opt) => {
                  const isSelected = context === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setContext(opt.id);
                      }}
                      className={`p-2 rounded-xl text-xs font-semibold text-center transition-smooth active-scale cursor-pointer ${
                        isSelected
                          ? 'bg-black dark:bg-white text-white dark:text-black shadow-xs'
                          : 'bg-black/[0.03] dark:bg-white/[0.05] text-black/70 dark:text-white/70 hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="hairline-t flex shrink-0 items-center justify-end gap-2 px-6 py-4">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onClose();
              }}
              className="btn btn-ghost btn-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim()}
              className="btn btn-primary btn-sm"
            >
              <Check className="w-3.5 h-3.5" />
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
