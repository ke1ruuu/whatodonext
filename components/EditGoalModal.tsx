'use client';

import React, { useState, useEffect } from 'react';
import { Goal, GoalCategory } from '@/types';
import { soundFX } from '@/lib/soundFX';
import { CategoryIcon } from '@/components/CategoryIcon';
import { X, Check } from 'lucide-react';

interface EditGoalModalProps {
  isOpen: boolean;
  onClose: () => void;
  goal: Goal | null;
  onUpdateGoal: (goalId: string, updates: Partial<Goal>) => void;
}

export const EditGoalModal: React.FC<EditGoalModalProps> = ({
  isOpen,
  onClose,
  goal,
  onUpdateGoal,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GoalCategory>('tech');
  const [whyStatement, setWhyStatement] = useState('');
  const [targetDate, setTargetDate] = useState('');

  useEffect(() => {
    if (goal) {
      setTitle(goal.title);
      setCategory(goal.category);
      setWhyStatement(goal.whyStatement || '');
      setTargetDate(goal.targetDate || '');
    }
  }, [goal, isOpen]);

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

  if (!isOpen || !goal) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    soundFX.playPop();
    onUpdateGoal(goal.id, {
      title: title.trim(),
      category,
      whyStatement: whyStatement.trim() || undefined,
      targetDate: targetDate.trim() || undefined,
      icon: category,
    });
    onClose();
  };

  const CATEGORIES: { id: GoalCategory; label: string }[] = [
    { id: 'tech', label: 'Tech' },
    { id: 'business', label: 'Business' },
    { id: 'health', label: 'Health' },
    { id: 'writing', label: 'Writing' },
    { id: 'learning', label: 'Learn' },
    { id: 'life', label: 'Life' },
  ];

  return (
    <div
      className="scrim animate-fade-in z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Goal"
    >
      <div className="glass-modal sheet-split animate-entrance relative w-full max-w-lg">
        {/* Header */}
        <div className="hairline flex shrink-0 items-start justify-between px-6 pb-4 pt-6">
          <div>
            <h2 className="type-title">Edit Goal</h2>
            <p className="type-label mt-1">
              Update goal title, category, and driving statement.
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
            {/* Title Input */}
            <div>
              <label className="type-eyebrow mb-1.5 block">Goal Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Goal title"
                autoFocus
                className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 font-medium"
              />
            </div>

            {/* Category Selector */}
            <div>
              <label className="type-eyebrow mb-1.5 block">Category</label>
              <div className="grid grid-cols-3 gap-1.5">
                {CATEGORIES.map((cat) => {
                  const isSelected = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setCategory(cat.id);
                      }}
                      className={`p-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-smooth active-scale cursor-pointer ${
                        isSelected
                          ? 'bg-black dark:bg-white text-white dark:text-black shadow-xs'
                          : 'bg-black/[0.03] dark:bg-white/[0.05] text-black/70 dark:text-white/70 hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <CategoryIcon category={cat.id} className="w-3.5 h-3.5" />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Why Statement */}
            <div>
              <label className="type-eyebrow mb-1.5 block">
                Why Statement (Motivation)
              </label>
              <textarea
                value={whyStatement}
                onChange={(e) => setWhyStatement(e.target.value)}
                placeholder="e.g. Build a standout product with world-class craft"
                rows={2}
                className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 font-medium resize-none"
              />
            </div>

            {/* Target Date */}
            <div>
              <label className="type-eyebrow mb-1.5 block">Target Date</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 font-medium"
              />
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
