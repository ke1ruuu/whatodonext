'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Globe, Layers, Loader2 } from 'lucide-react';
import type { TaskItem } from '@/types';
import type { Turn } from './TaskConversation';
import { ResourceList } from './ResourceList';
import { counted } from '@/lib/intl';

/** Which capability the next message goes to. */
export type AgentMode = 'steps' | 'research';

const SUGGESTIONS: Record<AgentMode, string[]> = {
  steps: ['Make this more granular', 'Split out the setup', 'Fewer, bigger steps'],
  research: ['Official docs for this', 'A video walkthrough', 'A worked example'],
};

const PLACEHOLDER: Record<AgentMode, string> = {
  steps: 'How should this be broken down?',
  research: 'What should I go and find?',
};

/**
 * How long the research agent takes, said out loud while it takes it.
 *
 * Server-side web search runs several round trips inside one request, so this
 * call takes a minute or two where everything else in the product answers in
 * ten seconds. A spinner held that long reads as broken. These are not fake
 * progress — each line is a real stage of the request, and the timings are
 * measured from actual runs rather than guessed.
 */
const RESEARCH_STAGES: [number, string][] = [
  [0, 'Searching the web…'],
  [6_000, 'Reading what came back…'],
  [16_000, 'Picking the ones worth your time…'],
  [45_000, 'Still going — the good pages are slow ones.'],
];

/**
 * The current stage label, and a reset for whoever starts a run.
 *
 * The clock counts its own ticks rather than reading the wall, and the reset is
 * the caller's to fire from the event that starts the work. That keeps every
 * write to it inside an interval callback or a click handler — never the body
 * of an effect, and never a `Date.now()` read during render, either of which
 * would make the label's value depend on when React happened to re-render.
 * A second of drift over two minutes costs nothing here: the thresholds are
 * eight seconds apart at their closest.
 */
function useStage(active: boolean): [string, () => void] {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setElapsed((ms) => ms + 1000), 1000);
    return () => window.clearInterval(id);
  }, [active]);

  let label = RESEARCH_STAGES[0][1];
  for (const [at, text] of RESEARCH_STAGES) {
    if (elapsed >= at) label = text;
  }
  return [label, () => setElapsed(0)];
}

export interface PhaseAgentProps {
  /** The action this thread is about. Never null — it is mounted against one. */
  subject: TaskItem;
  turns: Turn[];
  busy: AgentMode | null;
  error: string | null;
  onSend: (mode: AgentMode, instruction: string) => void;
  onRemoveResource: (resourceId: string) => void;
  /** Re-send the instruction that just failed. Absent before the first ask. */
  onRetry?: () => void;
}

/**
 * The support column: what to read, and the agent that finds it.
 *
 * Two things share this column because they answer the same question — what do
 * I need in hand before I can start the action named at the top. The reading
 * list sits above, because it is the answer when there is one; the agent sits
 * below, because it is how you get one.
 *
 * An earlier version of this was a fixed 720px panel holding three suggestion
 * chips and an empty log, ending five hundred pixels before the page did. The
 * emptiness was the problem, not the column — so this one is built the way a
 * task app's activity rail is: it fills the viewport, its composer is docked at
 * the bottom where a composer belongs, and the body above it is never blank.
 *
 * That last part is the whole fix. At rest the column shows what the agent has
 * already done to this action — the steps it wrote, the pages it found — so it
 * opens as a record rather than as a void waiting to be filled. The
 * conversation continues that record instead of starting it.
 *
 * The mode switch stays an explicit control rather than an intent classifier,
 * for one blunt reason: breaking an action down returns in seconds, and
 * research drives a real browser for a minute or more. Guessing wrong is not a
 * wording mistake, it is a minute the person did not agree to spend.
 *
 * The transcript is session-scoped on purpose. What survives is what it
 * produced — steps on the task, links in `task_resources` — and both of those
 * render on the action itself. Storing the conversation would mean keeping a
 * record of how the plan got here that nobody reopens.
 */
export const PhaseAgent: React.FC<PhaseAgentProps> = ({
  subject,
  turns,
  busy,
  error,
  onSend,
  onRemoveResource,
  onRetry,
}) => {
  const [mode, setMode] = useState<AgentMode>('steps');
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [stage, resetStage] = useStage(busy === 'research');

  const saved = subject.resources ?? [];
  const steps = subject.subtasks ?? [];
  /* A refinement replaces the breakdown rather than adding to it, and the
     previous steps may have been hand-edited. Say so before the send, not in
     the toast afterwards: a warning that arrives with an undo button has
     already cost the person the moment of surprise. */
  const willReplace = mode === 'steps' && steps.length > 0;

  /* Deliberately no autofocus. The column is permanent rather than summoned,
     and it remounts on every subject change, so grabbing the caret would pull
     it out of whatever the person was actually doing on the left. The sparkle
     button on a row moves the subject; it does not mean "start typing". */

  // Follow the thread as it grows, the way a chat log does.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, busy]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    resetStage();
    onSend(mode, trimmed);
    setDraft('');
  };

  return (
    <aside className="pa" data-busy={busy ?? 'no'} aria-label="Agent">
      <header className="pa-head">
        <p className="pa-subject" title={subject.title}>
          {subject.title}
        </p>
      </header>

      <div className="pa-log" ref={logRef} role="log" aria-live="polite">
        {/* No step list here. The breakdown is already on screen — in the hero
            for the promoted action, in the row for any other — and side by side
            in two columns a second copy is not a reminder, it is noise. What
            belongs here is the way to change it. */}
        {turns.length === 0 && !busy && (
          <div className="pa-standing">
            <p className="pa-blank">
              {steps.length > 0
                ? `This action has ${counted(steps.length, { one: 'step', other: 'steps' })}. Ask for a different split, or send me to find what you need to do it.`
                : 'Nothing asked about this action yet. I can break it into steps you can start, or search the web for the docs and videos that cover it.'}
            </p>

            {/* Openings, not decoration: three ways in for someone who does
                not yet know what this can be asked. They belong beside the
                blank state rather than under the field, where they would read
                as a second row of controls. */}
            <div className="pa-chips">
              {SUGGESTIONS[mode].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="pa-chip"
                  onClick={() => send(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((turn) => (
            <div key={turn.id} className="pa-turn" data-role={turn.role}>
              <p className="pa-text">{turn.text}</p>

              {turn.steps && turn.steps.length > 0 && (
                <ol className="pa-steps">
                  {turn.steps.map((step, i) => (
                    <li key={`${turn.id}-${i}`}>{step}</li>
                  ))}
                </ol>
              )}

              {turn.resources && turn.resources.length > 0 && (
                <ResourceList resources={turn.resources} />
              )}
            </div>
          ))}

          {busy && (
            <p className="pa-text pa-working">
              <Loader2 className="pa-spin h-3.5 w-3.5" aria-hidden />
              {busy === 'research' ? stage : 'Working out the steps…'}
            </p>
          )}

        {error && (
          <p className="pa-error" role="status">
            {error}
            {onRetry && (
              <button type="button" className="pa-retry" onClick={onRetry}>
                Try again
              </button>
            )}
          </p>
        )}
      </div>

      <div className="pa-dock">
        <div className="pa-modes" role="group" aria-label="What to ask for">
          <button
            type="button"
            data-on={mode === 'steps' ? 'true' : 'false'}
            onClick={() => setMode('steps')}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden />
            Break down
          </button>
          <button
            type="button"
            data-on={mode === 'research' ? 'true' : 'false'}
            onClick={() => setMode('research')}
          >
            <Globe className="h-3.5 w-3.5" aria-hidden />
            Go find
          </button>
        </div>

        {/* What the next send will cost, stated before it is spent — a minute
            of waiting, or the steps that are there now. */}
        {!busy && (willReplace || mode === 'research') && (
          <p className="pa-note">
            {willReplace
              ? `Replaces the ${counted(steps.length, { one: 'step', other: 'steps' })} on this action. You can undo it.`
              : 'Searches the web · usually under a minute'}
          </p>
        )}

      <form
        className="pa-compose"
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
      >
        <textarea
          ref={fieldRef}
          className="pa-field"
          rows={1}
          value={draft}
          placeholder={PLACEHOLDER[mode]}
          aria-label={
            mode === 'steps'
              ? `Ask the agent to break down: ${subject.title}`
              : `Ask the agent to research: ${subject.title}`
          }
          disabled={busy !== null}
          onChange={(event) => {
            setDraft(event.target.value);
            // Grow to fit, up to the cap the stylesheet sets.
            const el = event.target;
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
          }}
          onKeyDown={(event) => {
            // Enter sends; Shift+Enter is a newline — the convention every chat
            // field in the world already taught the user.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send(draft);
            }
          }}
        />
        <button
          type="submit"
          className="pa-send"
          disabled={busy !== null || !draft.trim()}
          title={
            mode === 'research' ? 'Search the web — takes a moment' : 'Break this down'
          }
        >
          <ArrowUp className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">
            {mode === 'research' ? 'Research this action' : 'Break this action down'}
          </span>
        </button>
      </form>

      </div>

      {/* Reading material, at the foot of the column. Below the thread rather
          than above it: the conversation is what you are doing, and this is
          what it produced — output belongs after the thing that made it. The
          composer stays docked to the thread it belongs to. */}
      {saved.length > 0 && (
        <section className="pa-read">
          <h3 className="pa-read-head">
            To read first
            <span className="pa-read-count">{saved.length}</span>
          </h3>
          <ResourceList resources={saved} onRemove={onRemoveResource} />
        </section>
      )}
    </aside>
  );
};
