'use client';

import React from 'react';
import { Clock, X, Zap } from 'lucide-react';
import { FilterOptions, EnergyLevel } from '@/types';
import type { RouteSummary } from '@/lib/workflowGraph';
import { counted } from '@/lib/intl';

interface QuickFilterBarProps {
  filters: FilterOptions;
  onChangeFilters: (filters: FilterOptions) => void;
  /** What the canvas found under these settings. Omitted, the island says nothing. */
  route?: RouteSummary;
}

const TIME_OPTIONS: { label: string; full: string; value?: number }[] = [
  { label: 'Any', full: 'Any amount of time', value: undefined },
  { label: '15m', full: '15 minutes', value: 15 },
  { label: '30m', full: '30 minutes', value: 30 },
  { label: '1h', full: '1 hour', value: 60 },
];

const ENERGY_OPTIONS: { label: string; full: string; value: EnergyLevel | 'any' }[] = [
  { label: 'Any', full: 'Any energy level', value: 'any' },
  { label: 'Low', full: 'Low energy', value: 'low' },
  { label: 'Mid', full: 'Medium energy', value: 'medium' },
  { label: 'High', full: 'High energy', value: 'high' },
];

/**
 * The way out of a constraint that found nothing, named for its button.
 *
 * The relief the graph proposes can loosen the time, the energy, or both, and
 * the label has to say which — "Try 30m" and "Clear both" are different offers
 * and a person about to lose their own answer deserves to know which one they
 * are accepting.
 */
function reliefLabel(
  relief: FilterOptions,
  filters: FilterOptions,
  energy: EnergyLevel | 'any'
): string {
  const timeMoved = relief.maxMinutes !== filters.maxMinutes;
  const energyMoved = (relief.energyLevel ?? 'any') !== energy;

  if (timeMoved && energyMoved) return 'Clear both';
  if (timeMoved) {
    const rung = TIME_OPTIONS.find((opt) => opt.value === relief.maxMinutes);
    return relief.maxMinutes === undefined ? 'Try any length' : `Try ${rung?.label}`;
  }
  if (energyMoved) return 'Try any energy';
  return 'Clear';
}

/**
 * What the engine is currently set to.
 *
 * One island on the drawing rather than a row of labelled controls: the canvas
 * is the page, and everything floating on it is a capsule inset from the edge —
 * the dock, the caption, the zoom cluster. This reads as one of those.
 *
 * The milestone select is gone. It duplicated the canvas: picking a phase is
 * what clicking a node does, and a dropdown listing the same phases the drawing
 * already shows was a second, worse way to say it. Time and energy stay because
 * they are the two things the canvas cannot express — they describe the person,
 * not the plan.
 *
 * What the island now also does is report back. Setting a constraint lights a
 * route on the canvas, and a control that changes the drawing without ever
 * saying what it changed leaves the person to count cards.
 */
export const QuickFilterBar: React.FC<QuickFilterBarProps> = ({
  filters,
  onChangeFilters,
  route,
}) => {
  const energy = filters.energyLevel ?? 'any';
  const isFiltered = filters.maxMinutes !== undefined || energy !== 'any';
  const relief = route?.relief;

  return (
    <div className="qf" role="group" aria-label="Filter the next action">
      <div className="qf-group">
        <Clock className="qf-icon" aria-hidden />
        <div className="qf-track" role="group" aria-label="Time available">
          {TIME_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              className="qf-opt"
              aria-pressed={filters.maxMinutes === opt.value}
              aria-label={opt.full}
              title={opt.full}
              onClick={() => onChangeFilters({ ...filters, maxMinutes: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <span className="qf-sep" aria-hidden />

      <div className="qf-group">
        {/* A lightning bolt, not a battery: Lucide's battery is an outlined
            rectangle that reads as a blank box at 14px. */}
        <Zap className="qf-icon" aria-hidden />
        <div className="qf-track" role="group" aria-label="Energy level">
          {ENERGY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="qf-opt"
              aria-pressed={energy === opt.value}
              aria-label={opt.full}
              title={opt.full}
              onClick={() => onChangeFilters({ ...filters, energyLevel: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* A rule, then the readout. It shares the canvas's vocabulary — each lit
          card says "3 fit", and this is their sum — so the two halves of the
          answer teach each other. */}
      {route?.constrained && <span className="qf-sep" aria-hidden />}
      {route?.constrained && (
        <p
          className="qf-read"
          role="status"
          data-empty={route.ready + route.ahead === 0}
        >
          {route.ready + route.ahead > 0 ? (
            <>
              {/* Ready and ahead are different answers to "what can I do", and
                  a single total would report ten things to choose from when
                  every one of them is behind a closed gate. */}
              <span className="qf-read-line" aria-hidden>
                {route.ready > 0 ? `${route.ready} ready` : 'None ready'}
                {route.ahead > 0 && ` · ${route.ahead} ahead`}
              </span>
              <span className="sr-only">
                {route.ready > 0
                  ? `${counted(route.ready, {
                      one: 'action fits',
                      other: 'actions fit',
                    })} and can be started now`
                  : 'Nothing you can start yet fits'}
                {route.ahead > 0 &&
                  `, and ${counted(route.ahead, {
                    one: 'more fits',
                    other: 'more fit',
                  })} further along the route`}
                .
              </span>
            </>
          ) : (
            <>
              <span>Nothing fits</span>
              {relief && (
                <button
                  type="button"
                  className="qf-relief"
                  onClick={() => onChangeFilters(relief)}
                >
                  {reliefLabel(relief, filters, energy)}
                </button>
              )}
            </>
          )}
        </p>
      )}

      {/* Reserved rather than conditionally rendered: a control that appears
          mid-row shoves the whole island sideways under the pointer. */}
      <button
        type="button"
        className="qf-reset"
        onClick={() => onChangeFilters({})}
        hidden={!isFiltered}
        title="Clear filters"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
        <span className="sr-only">Clear filters</span>
      </button>
    </div>
  );
};
