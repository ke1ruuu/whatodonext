'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useRouter } from 'next/navigation';
import { Goal, Milestone } from '@/types';
import { createGoalAction } from '@/app/actions/goals';
import { advanceInterviewAction } from '@/app/actions/interview';
import { saveActiveGoalId } from '@/lib/storage';
import { soundFX } from '@/lib/soundFX';
import { buildWorkflowGraph } from '@/lib/workflowGraph';
import { IntakePlan } from '@/components/intake/IntakePlan';
import { ThinkingLine } from '@/components/intake/ThinkingLine';
import {
  ANSWER_SCRIPT,
  BUILD_SCRIPT,
  OPENING_SCRIPT,
  useThinkingLine,
} from '@/lib/thinking';
import {
  describeChange,
  horizonPhrase,
  looksLikeBuildRequest,
  EMPTY_BRIEF,
  GoalBrief,
  openingTurns,
  OutlinePhase,
  outlineChange,
  outlineToGoal,
  placeholder,
  planSummary,
  turn,
  Turn,
} from '@/lib/goalInterview';
import confetti from 'canvas-confetti';
import { ArrowUp, ChevronLeft, Mic, MicOff } from 'lucide-react';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((event: {
        results: { [index: number]: { [index: number]: { transcript: string } } };
      }) => void)
    | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function renderText(text: string): React.ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((chunk, i) =>
    chunk.startsWith('**') && chunk.endsWith('**') ? (
      <strong key={i} className="font-semibold">
        {chunk.slice(2, -2)}
      </strong>
    ) : (
      chunk
    )
  );
}

const emptySubscribe = () => () => {};

function speechAvailable(): boolean {
  return Boolean(
    (
      window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      }
    ).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown })
        .webkitSpeechRecognition
  );
}

/** What the surface is doing, which is one thing at a time. */
type Phase = 'talking' | 'building' | 'built' | 'saving';

export default function NewGoalPage() {
  const router = useRouter();

  const [turns, setTurns] = useState<Turn[]>(() => openingTurns());
  const [brief, setBrief] = useState<GoalBrief>(EMPTY_BRIEF);
  const [outline, setOutline] = useState<OutlinePhase[]>([]);
  const [chips, setChips] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>('talking');
  const [built, setBuilt] = useState<Goal | null>(null);
  const [buildStatus, setBuildStatus] = useState('');
  const [revision, setRevision] = useState('');
  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const canDictate = useSyncExternalStore(emptySubscribe, speechAvailable, () => false);
  const [notice, setNotice] = useState<string | null>(null);
  /* Open on a phone, where the sketch is a band that would otherwise cover the
     first question. Closed is the honest default there: nothing is drawn yet. */
  const [sketchOpen, setSketchOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  /* The sketch and the finished plan are the same object at two fidelities, so
     they go down the same path: a Goal, through the same graph builder, onto
     the same canvas the workspace draws. Nothing here knows how to lay out a
     roadmap, which is why what you watch being drawn is what you get. */
  const drawn = built ?? outlineToGoal(brief, outline);
  const graph = useMemo(() => buildWorkflowGraph(drawn, {}), [drawn]);

  /* One line, owned by whatever is currently running. The build's own stream
     reports real progress, so it overrides the script the moment it speaks. */
  const script = isThinking
    ? brief.goal
      ? ANSWER_SCRIPT
      : OPENING_SCRIPT
    : phase === 'building' || phase === 'saving'
      ? BUILD_SCRIPT
      : null;
  const thinking = useThinkingLine(script, buildStatus);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, isThinking, phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') router.push('/space');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  useEffect(() => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Recognition) return;

    const recognition = new Recognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      setIsListening(false);
      soundFX.playPop();
      inputRef.current?.focus();
    };
    recognition.onerror = () => {
      setIsListening(false);
      setNotice('Microphone unavailable. Type instead.');
    };
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
  }, []);

  const toggleDictation = () => {
    const recognition = recognitionRef.current;
    if (!recognition) {
      setNotice('This browser does not support dictation.');
      return;
    }
    if (isListening) {
      recognition.stop();
      setIsListening(false);
      return;
    }
    setNotice(null);
    try {
      recognition.start();
      setIsListening(true);
      soundFX.playClick();
    } catch {
      setIsListening(false);
    }
  };

  const autosize = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  /* Not `autosize` after clearing the value.

     `setInput('')` is queued, not applied, so the textarea still holds the
     sent text when the next line runs — `scrollHeight` measures three lines of
     a message that is already gone and the composer stays that tall for the
     rest of the conversation. Dropping the inline height hands it back to the
     one row the element is declared with. */
  const collapseComposer = () => {
    const el = inputRef.current;
    if (el) el.style.height = '';
  };

  /* ---- the conversation --------------------------------------------- */

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || isThinking || phase !== 'talking') return;

      const asked = [...turns, turn('user', text)];
      setTurns(asked);
      setInput('');
      collapseComposer();
      setChips([]);
      setNotice(null);
      soundFX.playClick();

      /* "That's enough." Straight to the build, with no model round trip in
         between — the one thing someone who has just asked you to stop asking
         questions must not get is another wait while something decides whether
         they meant it. Only once there is a goal and something drawn; before
         that there is nothing to build and the words are an answer. */
      if (outline.length > 0 && brief.goal && looksLikeBuildRequest(text)) {
        setTurns((prev) => [
          ...prev,
          turn('agent', 'Building it now — this takes a minute.'),
        ]);
        void build();
        return;
      }

      setIsThinking(true);

      try {
        const result = await advanceInterviewAction(text, brief, asked);
        const change = outlineChange(outline, result.outline);

        setBrief(result.brief);
        setOutline(result.outline);
        setChips(result.chips);
        setReady(result.ready);
        setRevision(describeChange(change));
        if (result.outline.length) setSketchOpen(true);
        if (change.added.length || change.removed.length) soundFX.playPop();

        setTurns((prev) => [
          ...prev,
          ...result.reply.map((line) => turn('agent', line)),
        ]);

        /* The agent heard a go-ahead the matcher did not — "I don't want to
           answer any more of these". Its reply already says it is building. */
        if (result.buildNow && result.outline.length > 0) {
          setIsThinking(false);
          void build(result.brief, result.outline);
        }
      } catch (err) {
        console.error('Interview turn failed', err);
        setNotice('That did not get through. Say it again and I will pick it up.');
      } finally {
        setIsThinking(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [brief, isThinking, outline, phase, turns]
  );

  /* ---- the build ------------------------------------------------------ */

  /** Draw the phases that have landed so far, keeping the brief's identity. */
  const setBuiltPartial = (milestones: Milestone[], current: GoalBrief) => {
    setBuilt({
      id: 'sketch',
      title: current.goal || 'New goal',
      originalPrompt: current.goal,
      category: current.category,
      createdAt: '',
      updatedAt: '',
      whyStatement: current.why || undefined,
      milestones,
    });
  };

  /**
   * Build the plan, save it, and land in the workspace.
   *
   * One motion, not three. The person has watched this drawing take shape for
   * the whole conversation and has already agreed to it — asking them to
   * approve it once more, and then to press save, is two clicks charged for
   * something they did by answering. If the save fails they get the plan back
   * with a retry, which is the only case where a review step earns its place.
   *
   * Takes the brief and outline as arguments because the agent's own
   * go-ahead arrives in the same tick as the state that carries it, and
   * reading them off state here would build the previous turn's plan.
   */
  const build = async (atBrief: GoalBrief = brief, atOutline = outline) => {
    setPhase('building');
    setNotice(null);
    setBuildStatus('');

    try {
      const response = await fetch('/api/ai/roadmap-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: atBrief.goal,
          category: atBrief.category,
          targetDays: atBrief.targetDays,
          brief: atBrief,
          outline: atOutline,
        }),
      });

      if (!response.ok || !response.body) throw new Error('The planner did not answer.');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finished: Goal | null = null;
      /* Phases arrive one at a time. They replace the sketch as they land, so
         the drawing deepens in place rather than being swapped for a new one. */
      const landed: Milestone[] = [];

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';

        for (const block of blocks) {
          const event = block.match(/event:\s*([^\n]+)/)?.[1]?.trim();
          const raw = block.match(/data:\s*([^\n]+)/)?.[1]?.trim();
          if (!event || !raw) continue;
          const data = JSON.parse(raw);

          if (event === 'thinking') {
            setBuildStatus(data.message);
          } else if (event === 'phase') {
            landed.push(data.milestone);
            setBuiltPartial(landed, atBrief);
            setBuildStatus(
              `${landed.length} of ${data.totalPhases} phases laid out`
            );
            soundFX.playPop();
          } else if (event === 'complete') {
            finished = data.goal;
          } else if (event === 'error') {
            throw new Error(data.message || 'The planner stopped early.');
          }
        }
      }

      if (!finished) throw new Error('The plan ended before it was finished.');
      const plan = atBrief.why
        ? { ...finished, whyStatement: atBrief.why }
        : finished;
      setBuilt(plan);
      setBuildStatus('Saving it to your goals');
      setRevision(`Plan ready: ${planSummary(plan)}. Saving.`);
      await save(plan);
    } catch (error) {
      setPhase('talking');
      setBuildStatus('');
      setNotice(
        error instanceof Error ? error.message : 'The plan could not be built.'
      );
    }
  };

  /** Persist and go. Failure is the one path that stops and shows the plan. */
  const save = async (plan: Goal) => {
    setPhase('saving');
    try {
      const saved = await createGoalAction(plan);
      if (!saved) {
        setNotice('The plan is built but it did not save. Try again.');
        setBuildStatus('');
        setPhase('built');
        return;
      }
      saveActiveGoalId(plan.id);
    } catch (err) {
      console.error('Failed to create goal', err);
      setNotice('The plan is built but it did not save. Try again.');
      setBuildStatus('');
      setPhase('built');
      return;
    }
    soundFX.playCelebration();
    try {
      confetti({
        particleCount: 70,
        spread: 70,
        origin: { y: 0.7 },
        colors: ['#1d1d1f', '#6e6e73', '#86868b', '#d2d2d7'],
      });
    } catch {}
    router.push('/space');
  };

  const restart = () => {
    setTurns(openingTurns());
    setBrief(EMPTY_BRIEF);
    setOutline([]);
    setChips([]);
    setReady(false);
    setBuilt(null);
    setPhase('talking');
    setRevision('');
    setInput('');
    setNotice(null);
    setSketchOpen(false);
    soundFX.playClick();
  };

  const canSend = input.trim().length > 0 && !isThinking && phase === 'talking';
  const busy = phase === 'building' || phase === 'saving';

  return (
    <div className="intake">
      <header className="intake-bar">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => router.push('/space')}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Goals
        </button>
        <h1 className="type-label t-secondary">New goal</h1>
        {brief.goal && (
          <p className="intake-bar-goal" title={brief.goal}>
            {brief.goal}
          </p>
        )}
      </header>

      <div className="intake-split">
        {/* ---- the conversation ---- */}
        <section className="intake-talk" aria-label="Planning conversation">
          <div ref={scrollRef} className="intake-scroll">
            <div className="intake-thread">
              {turns.map((t) =>
                t.role === 'agent' ? (
                  <p key={t.id} className="type-read turn-agent animate-entrance">
                    {renderText(t.text)}
                  </p>
                ) : (
                  <p key={t.id} className="type-body turn-user animate-entrance">
                    {t.text}
                  </p>
                )
              )}

              {/* The wait, said out loud. Sits where the next agent turn will
                  land, at the same indent, so it reads as the answer being
                  written rather than as a widget beside the conversation. */}
              {thinking.text && <ThinkingLine line={thinking} />}
            </div>
          </div>

          <div className="intake-composer">
            <div className="intake-thread">
              {notice && (
                <p className="type-label intake-notice" role="alert">
                  {notice}
                </p>
              )}

              {phase === 'built' || phase === 'saving' ? (
                <div className="intake-actions">
                  <p className="type-label t-secondary mr-auto">
                    {built ? planSummary(built) : ''} over {horizonPhrase(brief.targetDays)}
                  </p>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={restart}>
                    Start over
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => built && void save(built)}
                    disabled={busy || !built}
                  >
                    {phase === 'saving' ? 'Saving…' : 'Save to my goals'}
                  </button>
                </div>
              ) : (
                <>
                  {chips.length > 0 && !isThinking && phase === 'talking' && (
                    <div className="stagger intake-chips">
                      {chips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          className="chip"
                          onClick={() => send(chip)}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}

                  <form
                    className="composer-box"
                    onSubmit={(e) => {
                      e.preventDefault();
                      send(input);
                    }}
                  >
                    <textarea
                      ref={inputRef}
                      rows={1}
                      value={input}
                      autoFocus
                      disabled={busy}
                      className="composer-input type-body"
                      placeholder={placeholder(brief)}
                      aria-label={placeholder(brief)}
                      onChange={(e) => {
                        setInput(e.target.value);
                        autosize(e.target);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          send(input);
                        }
                      }}
                    />
                    {canDictate && (
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={toggleDictation}
                        aria-pressed={isListening}
                        title={isListening ? 'Stop dictation' : 'Dictate'}
                      >
                        {isListening ? (
                          <MicOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Mic className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span className="sr-only">
                          {isListening ? 'Stop dictation' : 'Dictate'}
                        </span>
                      </button>
                    )}
                    <button type="submit" className="send" disabled={!canSend}>
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">Send</span>
                    </button>
                  </form>

                  <div className="intake-foot">
                    <p className="type-label t-tertiary hidden items-center gap-1.5 sm:flex">
                      <span className="kbd">⏎</span> to send
                      <span aria-hidden="true">·</span>
                      <span className="kbd">⇧⏎</span> for a new line
                    </p>
                    {/* The way out of the conversation. It appears the moment
                        the next answer would only refine the plan, so nobody
                        has to guess how many more questions there are. */}
                    {ready && phase === 'talking' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void build()}
                        disabled={isThinking}
                      >
                        Build this plan
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* ---- the plan, drawn ---- */}
        <IntakePlan
          graph={graph}
          brief={brief}
          phaseCount={outline.length}
          status={buildStatus}
          finished={phase === 'built' || phase === 'saving'}
          open={sketchOpen}
          onToggle={() => setSketchOpen((isOpen) => !isOpen)}
        />
      </div>

      {/* The drawing is the whole right-hand column and a screen reader cannot
          see any of it. Every revision says what it did, here. */}
      <p className="sr-only" role="status" aria-live="polite">
        {revision}
      </p>
    </div>
  );
}
