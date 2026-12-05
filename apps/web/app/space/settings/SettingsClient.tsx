'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Keyboard, Laptop, Plug, RotateCcw, X } from 'lucide-react';
import { ConnectionsSection } from '@/components/settings/ConnectionsSection';
import { MachinesSection } from '@/components/settings/MachinesSection';
import { useConnections } from '@/components/settings/useConnections';
import '@/components/settings/settings.css';
import {
  ACTIONS,
  type ActionGroup,
  type ActionId,
  DEFAULT_KEYMAP,
  GROUPS,
  type Keymap,
  chordFromEvent,
  conflictsWith,
  formatBinding,
  reservedBy,
  saveKeymap,
  serializeChord,
} from '@/lib/keymap';
import { useIsApple, useKeymap } from '@/lib/useKeymap';

/**
 * Settings.
 *
 * Connections share the existing preferences rail with the keyboard editor.
 * The URL owns section selection so OAuth returns and browser back agree.
 */
export type Section = 'connections' | 'machines' | 'keyboard';

const SECTIONS: { id: Section; label: string; icon: typeof Keyboard }[] = [
  { id: 'connections', label: 'Connections', icon: Plug },
  { id: 'machines', label: 'Machines & SSH', icon: Laptop },
  { id: 'keyboard', label: 'Keyboard', icon: Keyboard },
];

export default function SettingsClient({ section = 'connections', githubResult }: { section?: Section; githubResult?: string }) {
  const router = useRouter();

  return (
    <main className="st">
      <header className="st-bar">
        <div className="st-bar-in">
          <button
            type="button"
            className="st-back"
            onClick={() => router.push('/space')}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Roadmap
          </button>
          <h1 className="st-title">Settings</h1>
        </div>
      </header>

      <div className="st-body">
        <nav className="st-rail" aria-label="Settings sections">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className="st-rail-item"
              aria-current={section === id ? 'page' : undefined}
              onClick={() => router.push(`/space/settings?section=${id}`, { scroll: false })}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </button>
          ))}
        </nav>

        <div className="st-col">{section === 'keyboard' ? <KeyboardSection /> : <ConnectionSections section={section} githubResult={githubResult} />}</div>
      </div>
    </main>
  );
}

function ConnectionSections({ section, githubResult }: { section: Exclude<Section, 'keyboard'>; githubResult?: string }) {
  const { data, error, refresh } = useConnections();
  return <>
    {error && <div className="st-feedback" role="alert"><p>{error}</p><button className="st-text-button" onClick={() => void refresh()}>Try again</button></div>}
    {!data && !error && <p className="st-detail" role="status">Loading connections…</p>}
    {data && (section === 'connections' ? <ConnectionsSection data={data} refresh={refresh} callback={githubResult} /> : <MachinesSection data={data} refresh={refresh} />)}
  </>;
}

/* ---------------------------------------------------------------------- */

function KeyboardSection() {
  /* Read straight from the store rather than copied into local state. The
     store is already the thing the rest of the app listens to, so writing to
     it is what makes a rebind take effect everywhere — and keeping a second
     copy here would be the one that drifts. */
  const map = useKeymap();
  const apple = useIsApple();
  const [recording, setRecording] = useState<ActionId | null>(null);

  const rebind = useCallback(
    (id: ActionId, binding: string | null) => {
      saveKeymap({ ...map, [id]: binding });
      setRecording(null);
    },
    [map]
  );

  /* The capture.

     Bound to the window in the capture phase, and only while a row is armed.
     The app's own shortcuts are listening on the same window, so without
     capture + `stopPropagation` the very act of pressing ⌘N to rebind it would
     also open a new goal and take the page away mid-recording. */
  useEffect(() => {
    if (!recording) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape') {
        setRecording(null);
        return;
      }
      const chord = chordFromEvent(event);
      if (!chord) return; // a modifier on its own — keep waiting
      rebind(recording, serializeChord(chord));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, rebind]);

  const changed = useMemo(
    () => ACTIONS.some((a) => map[a.id] !== DEFAULT_KEYMAP[a.id]),
    [map]
  );

  const labelOf = useMemo(
    () => new Map(ACTIONS.map((a) => [a.id, a.label])),
    []
  );

  return (
    <section className="st-section" aria-labelledby="st-kb">
      <div className="st-section-head">
        <div>
          <h2 className="st-section-title" id="st-kb">
            Keyboard
          </h2>
          <p className="st-section-lede">
            Click a shortcut and press the keys you want. {apple ? '⌘' : 'Ctrl'} works
            the same on every machine — one binding, both platforms. A few
            chords belong to the browser and never reach this page; those are
            called out where they happen.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={!changed}
          onClick={() => saveKeymap({ ...DEFAULT_KEYMAP })}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          Reset all
        </button>
      </div>

      {GROUPS.map((group) => (
        <Group
          key={group}
          group={group}
          map={map}
          apple={apple}
          recording={recording}
          labelOf={labelOf}
          onRecord={setRecording}
          onRebind={rebind}
        />
      ))}
    </section>
  );
}

interface GroupProps {
  group: ActionGroup;
  map: Keymap;
  apple: boolean;
  recording: ActionId | null;
  labelOf: Map<ActionId, string>;
  onRecord: (id: ActionId | null) => void;
  onRebind: (id: ActionId, binding: string | null) => void;
}

function Group({
  group,
  map,
  apple,
  recording,
  labelOf,
  onRecord,
  onRebind,
}: GroupProps) {
  const rows = ACTIONS.filter((a) => a.group === group);
  if (!rows.length) return null;

  return (
    <div className="st-group">
      <h3 className="st-group-title">{group}</h3>
      <ul className="st-rows">
        {rows.map((action) => {
          const binding = map[action.id];
          const armed = recording === action.id;
          const clashes = conflictsWith(map, action.id, binding);
          const custom = binding !== DEFAULT_KEYMAP[action.id];
          const taken = reservedBy(binding);

          return (
            <li key={action.id} className="st-row">
              <div className="st-row-text">
                <p className="st-row-label">
                  {action.label}
                  {action.scope && (
                    <span className="st-row-scope">{action.scope}</span>
                  )}
                </p>
                <p className="st-row-hint">{action.hint}</p>
                {taken && (
                  <p className="st-row-warn" role="status">
                    Your browser uses this for {taken} and will not pass it
                    through. Pick another.
                  </p>
                )}
                {clashes.length > 0 && (
                  <p className="st-row-clash" role="status">
                    Also{' '}
                    {clashes.map((id) => labelOf.get(id)).join(', ').toLowerCase()}
                    {' — whichever is listening will answer.'}
                  </p>
                )}
              </div>

              <div className="st-row-keys">
                <button
                  type="button"
                  className="st-key"
                  data-armed={armed ? 'true' : 'false'}
                  data-custom={custom ? 'true' : 'false'}
                  data-unbound={!binding ? 'true' : 'false'}
                  data-dead={taken ? 'true' : 'false'}
                  onClick={() => onRecord(armed ? null : action.id)}
                  aria-label={
                    armed
                      ? `Press the keys for ${action.label}, or Escape to cancel`
                      : `Change the shortcut for ${action.label}`
                  }
                >
                  {armed ? (
                    <span className="st-key-wait">Press keys…</span>
                  ) : binding ? (
                    formatBinding(binding, apple)
                  ) : (
                    <span className="st-key-none">Not set</span>
                  )}
                </button>

                {/* Two different retreats, and they are not the same thing:
                    clearing leaves the action with no shortcut, resetting puts
                    the default back. Only ever one of them is useful. */}
                {custom ? (
                  <button
                    type="button"
                    className="st-row-act"
                    onClick={() => onRebind(action.id, DEFAULT_KEYMAP[action.id])}
                    title={`Reset to ${formatBinding(DEFAULT_KEYMAP[action.id], apple)}`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                    <span className="sr-only">
                      Reset {action.label} to its default shortcut
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="st-row-act"
                    disabled={!binding}
                    onClick={() => onRebind(action.id, null)}
                    title="Remove this shortcut"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                    <span className="sr-only">
                      Remove the shortcut for {action.label}
                    </span>
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
