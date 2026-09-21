import { useEffect, useState } from 'react';

/**
 * What the agent is doing while you wait for it.
 *
 * A turn of the intake conversation takes twenty seconds or more: the model
 * reads the transcript, pulls every field it can out of the answer, redraws
 * the outline, works out what it still does not know, and picks a question.
 * Three dots say none of that. They say "something is happening", which the
 * person had already guessed, and then they say it for twenty seconds.
 *
 * ### These are stages, not flavour
 *
 * Every line below corresponds to work the agent genuinely does, in the order
 * it does it. The timings are estimates of when each stage is likely running,
 * not measurements — the model returns one structured object at the end, so
 * there is no progress to report from inside it. That makes this an honest
 * account of the process and a dishonest clock, which is the right way round:
 * a person waiting wants to know what is being done, and inventing a
 * percentage to go with it would be the lie.
 *
 * Nothing here claims a step that is not happening. "Checking this is
 * something I can plan" appears on the first turn only, because the intent
 * verifier only runs on the first turn.
 */

export interface ThinkingBeat {
  /** Milliseconds into the wait when this line takes over. */
  at: number;
  text: string;
}

export type ThinkingScript = readonly ThinkingBeat[];

/** The opening turn, which runs the intent check before the interview call. */
export const OPENING_SCRIPT: ThinkingScript = [
  { at: 0, text: 'Reading what you wrote' },
  { at: 1400, text: 'Checking this is something I can plan' },
  { at: 4500, text: 'Working out what I still need to know' },
  { at: 9000, text: 'Sketching the shape of it' },
  { at: 20000, text: 'Still going — this one is taking a while' },
];

/** Every turn after the first: extract, redraw, decide what to ask. */
export const ANSWER_SCRIPT: ThinkingScript = [
  { at: 0, text: 'Reading your answer' },
  { at: 1600, text: 'Working out what that changes' },
  { at: 5000, text: 'Redrawing the plan' },
  { at: 11000, text: 'Deciding what to ask next' },
  { at: 20000, text: 'Still going — this one is taking a while' },
];

/**
 * The build, until the stream says otherwise.
 *
 * Short on purpose: the roadmap stream emits real progress — a message per
 * phase as it lands — and the moment the first one arrives it replaces this.
 * These two lines only cover the gap before the connection is open.
 */
export const BUILD_SCRIPT: ThinkingScript = [
  { at: 0, text: 'Opening the planner' },
  { at: 2500, text: 'Laying out the phases' },
];

/** Elapsed time stays hidden until the wait is long enough to be worth naming. */
const SHOW_ELAPSED_AFTER = 5;

export interface ThinkingLine {
  text: string;
  /** Whole seconds waited, for the caller to show once it is worth showing. */
  seconds: number;
  showElapsed: boolean;
}

/**
 * Walks a script in real time.
 *
 * @param script  The stages for whatever is running, or null when nothing is.
 * @param override  A real message from the thing itself — a phase landing in
 *                  the roadmap stream. It wins: an actual report always beats
 *                  an estimate of what is probably happening.
 */
export function useThinkingLine(
  script: ThinkingScript | null,
  override?: string
): ThinkingLine {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!script) return;
    const started = Date.now();
    const id = window.setInterval(() => setElapsed(Date.now() - started), 400);
    /* Reset on the way out rather than on the way in. Zeroing it in the effect
       body is a synchronous setState that cascades a render; doing it in the
       cleanup means the next wait starts from zero without one, because a
       cleanup always runs before the effect that replaces it. */
    return () => {
      window.clearInterval(id);
      setElapsed(0);
    };
  }, [script]);

  if (!script) return { text: '', seconds: 0, showElapsed: false };

  const seconds = Math.floor(elapsed / 1000);
  const beat = [...script].reverse().find((b) => elapsed >= b.at);
  return {
    text: override || beat?.text || script[0].text,
    seconds,
    /* Never alongside an override. The roadmap stream counts its own seconds
       into the message it sends, so adding ours put two clocks a centimetre
       apart disagreeing by two. Whoever owns the words owns the clock. */
    showElapsed: !override && seconds >= SHOW_ELAPSED_AFTER,
  };
}
