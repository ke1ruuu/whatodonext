'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2, Sparkles } from 'lucide-react';
import type { TaskItem, TaskResource } from '@/types';

/** One turn. The transcript lives for the session; what it produced persists. */
export interface Turn {
  id: string;
  role: 'you' | 'agent';
  text: string;
  /** On an agent turn that produced steps: what it produced. */
  steps?: string[];
  /**
   * On a research turn: the pages the agent opened, already saved against the
   * task. Rendered by `PhaseAgent`; the canvas sheet has no research and will
   * simply never see this set.
   */
  resources?: TaskResource[];
}

interface TaskConversationProps {
  /** The task being detailed, or null when nothing is selected yet. */
  task: TaskItem | null;
  turns: Turn[];
  busy: boolean;
  error: string | null;
  onSend: (instruction: string) => void;
  onPickTask: () => void;
}

const SUGGESTIONS = [
  'Make this more granular',
  'Split out the setup steps',
  'Fewer, bigger steps',
];

/**
 * Ask the agent to detail a task.
 *
 * A conversation rather than a button because "break this down" is not one
 * instruction — the useful version is "more granular", "split the config out",
 * "that is too fine, merge the last two". Each turn re-runs the breakdown with
 * the previous steps in hand, so a follow-up refines instead of restarting.
 *
 * The transcript is deliberately session-scoped. What survives is the
 * breakdown, which is on the task and on the canvas; the conversation is how
 * it got there, and keeping it would mean a store for something nobody reopens.
 */
export const TaskConversation: React.FC<TaskConversationProps> = ({
  task,
  turns,
  busy,
  error,
  onSend,
  onPickTask,
}) => {
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  // Follow the conversation as it grows, the way a chat log does.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, busy]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy || !task) return;
    onSend(trimmed);
    setDraft('');
  };

  if (!task) {
    return (
      <div className="tc tc-empty">
        <Sparkles className="h-4 w-4" aria-hidden />
        <p>
          Pick an action above, then ask for the detail you want — more granular
          steps, a different split, fewer of them.
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onPickTask}>
          Choose an action
        </button>
      </div>
    );
  }

  return (
    <div className="tc">
      <div className="tc-subject">
        <span className="tc-subject-label">Detailing</span>
        <span className="tc-subject-title">{task.title}</span>
      </div>

      <div className="tc-log" ref={logRef} role="log" aria-live="polite">
        {turns.length === 0 && !busy && (
          <div className="tc-suggest">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className="tc-chip"
                onClick={() => send(s)}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {turns.map((turn) => (
          <div key={turn.id} className="tc-turn" data-role={turn.role}>
            <p className="tc-text">{turn.text}</p>
            {turn.steps && turn.steps.length > 0 && (
              <ol className="tc-steps">
                {turn.steps.map((step, i) => (
                  <li key={`${turn.id}-${i}`}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        ))}

        {busy && (
          <div className="tc-turn" data-role="agent">
            <p className="tc-text tc-working">
              <Loader2 className="h-3.5 w-3.5 tc-spin" aria-hidden />
              Working out the steps…
            </p>
          </div>
        )}

        {error && (
          <p className="tc-error" role="status">
            {error}
          </p>
        )}
      </div>

      <form
        className="tc-compose"
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
      >
        <textarea
          ref={fieldRef}
          className="tc-field"
          rows={1}
          value={draft}
          placeholder={
            turns.length ? 'Refine the steps…' : 'How should this be broken down?'
          }
          aria-label="Ask the agent to detail this action"
          disabled={busy}
          onChange={(event) => {
            setDraft(event.target.value);
            // Grow to fit, up to the cap the stylesheet sets.
            const el = event.target;
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
          }}
          onKeyDown={(event) => {
            // Enter sends; Shift+Enter is a newline — the convention every
            // chat field in the world already taught the user.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send(draft);
            }
          }}
        />
        <button
          type="submit"
          className="tc-send"
          disabled={busy || !draft.trim()}
          title="Send"
        >
          <ArrowUp className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">Send</span>
        </button>
      </form>
    </div>
  );
};
