'use client';

import React from 'react';
import { FilterOptions, Milestone, EnergyLevel } from '@/types';

interface QuickFilterBarProps {
  filters: FilterOptions;
  onChangeFilters: (filters: FilterOptions) => void;
  milestones: Milestone[];
}

const TIME_OPTIONS: { label: string; value?: number }[] = [
  { label: 'Any', value: undefined },
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '1 hr', value: 60 },
];

const ENERGY_OPTIONS: { label: string; value: EnergyLevel | 'any' }[] = [
  { label: 'Any', value: 'any' },
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
];

/**
 * What the engine is currently set to. Native segmented controls — a recessed
 * track with the selection raised out of it — so the state reads at a glance
 * without a single coloured chip.
 */
export const QuickFilterBar: React.FC<QuickFilterBarProps> = ({
  filters,
  onChangeFilters,
  milestones,
}) => {
  const energy = filters.energyLevel ?? 'any';
  const milestoneId = filters.milestoneId ?? 'all';
  const isFiltered =
    filters.maxMinutes !== undefined || energy !== 'any' || milestoneId !== 'all';

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="flex items-center gap-2.5">
        <span className="type-eyebrow">Time</span>
        <div className="segmented" role="group" aria-label="Filter by time available">
          {TIME_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              aria-pressed={filters.maxMinutes === opt.value}
              onClick={() => onChangeFilters({ ...filters, maxMinutes: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <span className="type-eyebrow">Energy</span>
        <div className="segmented" role="group" aria-label="Filter by energy level">
          {ENERGY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={energy === opt.value}
              onClick={() => onChangeFilters({ ...filters, energyLevel: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {milestones.length > 1 && (
        <div className="flex items-center gap-2.5">
          <span className="type-eyebrow">Milestone</span>
          <select
            className="field type-body w-auto py-1.5 pr-8 text-[0.8125rem]"
            value={milestoneId}
            onChange={(e) =>
              onChangeFilters({ ...filters, milestoneId: e.target.value })
            }
            aria-label="Filter by milestone"
          >
            <option value="all">All milestones</option>
            {milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {isFiltered && (
        <button
          type="button"
          className="btn btn-ghost btn-sm animate-fade-in"
          onClick={() => onChangeFilters({})}
        >
          Reset
        </button>
      )}
    </div>
  );
};
