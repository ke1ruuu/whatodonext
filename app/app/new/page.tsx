'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Goal, GoalCategory, Milestone } from '@/types';
import { createGoalAction } from '@/app/actions/goals';
import { generateAIRoadmapAction } from '@/app/actions/ai';
import { advanceDynamicInterviewAction } from '@/app/actions/interview';
import { LiveRoadmapBuilder } from '@/components/LiveRoadmapBuilder';
import { saveActiveGoalId } from '@/lib/storage';
import { soundFX } from '@/lib/soundFX';
import { CategoryIcon } from '@/components/CategoryIcon';
import {
  chipsFor,
  CATEGORY_LABEL,
  Draft,
  EMPTY_DRAFT,
  openingTurns,
  placeholderFor,
  planSummary,
  StepId,
  turn,
  Turn,
  buildGoal,
} from '@/lib/goalInterview';
import confetti from 'canvas-confetti';
import { ArrowUp, ChevronLeft, Mic, MicOff, Sparkles } from 'lucide-react';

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

export default function NewGoalPage() {
  const router = useRouter();

  const [turns, setTurns] = useState<Turn[]>([]);
  const [step, setStep] = useState<StepId>('goal');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [preview, setPreview] = useState<Goal | null>(null);
  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isGeneratingRoadmap, setIsGeneratingRoadmap] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [canDictate, setCanDictate] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Live streaming states
  const [liveThinking, setLiveThinking] = useState('');
  const [livePhases, setLivePhases] = useState<Milestone[]>([]);
  const [isStreamComplete, setIsStreamComplete] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const timers = useRef<number[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const say = useCallback((lines: string[]) => {
    if (lines.length === 0) {
      setIsThinking(false);
      return;
    }
    setIsThinking(true);
    lines.forEach((line, i) => {
      const id = window.setTimeout(() => {
        setTurns((prev) => [...prev, turn('agent', line)]);
        if (i === lines.length - 1) setIsThinking(false);
      }, 80 + i * 140);
      timers.current.push(id);
    });
  }, []);

  useEffect(() => {
    const [first, ...rest] = openingTurns();
    setTurns([first]);
    say(rest.map((t) => t.text));
  }, [say]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, isThinking, step, livePhases]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') router.push('/app');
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
    setCanDictate(true);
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

  const streamRoadmap = async (targetDraft: Draft) => {
    setIsGeneratingRoadmap(true);
    setLivePhases([]);
    setIsStreamComplete(false);
    setLiveThinking(`Deconstructing "${targetDraft.prompt}" across dynamic phases...`);

    try {
      const response = await fetch('/api/ai/roadmap-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: targetDraft.prompt,
          category: targetDraft.category,
          targetDays: targetDraft.targetDays,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error('Streaming unavailable, falling back');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalizedGoal: Goal | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const block of lines) {
          const eventMatch = block.match(/event:\s*([^\n]+)/);
          const dataMatch = block.match(/data:\s*([^\n]+)/);
          if (eventMatch && dataMatch) {
            const eventType = eventMatch[1].trim();
            const data = JSON.parse(dataMatch[1].trim());

            if (eventType === 'thinking') {
              setLiveThinking(data.message);
            } else if (eventType === 'phase') {
              soundFX.playPop();
              setLiveThinking(data.message);
              setLivePhases((prev) => [...prev, data.milestone]);
            } else if (eventType === 'complete') {
              finalizedGoal = data.goal;
              setIsStreamComplete(true);
              soundFX.playCelebration();
            }
          }
        }
      }

      if (finalizedGoal) {
        setPreview(
          targetDraft.why
            ? { ...finalizedGoal, whyStatement: targetDraft.why }
            : finalizedGoal
        );
      } else {
        const directGoal = await generateAIRoadmapAction(
          targetDraft.prompt,
          targetDraft.category,
          targetDraft.targetDays
        );
        setPreview(
          targetDraft.why
            ? { ...directGoal, whyStatement: targetDraft.why }
            : directGoal
        );
      }
    } catch {
      try {
        const directGoal = await generateAIRoadmapAction(
          targetDraft.prompt,
          targetDraft.category,
          targetDraft.targetDays
        );
        setPreview(
          targetDraft.why
            ? { ...directGoal, whyStatement: targetDraft.why }
            : directGoal
        );
      } catch {
        setPreview(buildGoal(targetDraft));
      }
    } finally {
      setIsGeneratingRoadmap(false);
    }
  };

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || isThinking || step === 'review') return;

      setTurns((prev) => [...prev, turn('user', text)]);
      setInput('');
      autosize(inputRef.current);
      soundFX.playClick();
      setIsThinking(true);

      try {
        const result = await advanceDynamicInterviewAction(step, text, draft);
        setDraft(result.draft);
        setStep(result.next);

        if (result.next === 'review') {
          streamRoadmap(result.draft);
        }

        say(result.reply);
      } catch (err) {
        console.error('Interview step error:', err);
        setIsThinking(false);
      }
    },
    [draft, isThinking, say, step]
  );

  const restart = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setStep('goal');
    setDraft(EMPTY_DRAFT);
    setPreview(null);
    setLivePhases([]);
    setIsStreamComplete(false);
    setInput('');
    setNotice(null);
    const [first, ...rest] = openingTurns();
    setTurns([first]);
    say(rest.map((t) => t.text));
    soundFX.playClick();
  };

  const create = async () => {
    if (!preview || isSaving) return;
    setIsSaving(true);
    try {
      await createGoalAction(preview);
    } catch (err) {
      console.error('Failed to create goal', err);
    }
    saveActiveGoalId(preview.id);
    soundFX.playCelebration();
    try {
      confetti({
        particleCount: 70,
        spread: 70,
        origin: { y: 0.7 },
        colors: ['#1d1d1f', '#6e6e73', '#86868b', '#d2d2d7'],
      });
    } catch {}
    router.push('/app');
  };

  const chips = chipsFor(step, draft);
  const canSend = input.trim().length > 0 && !isThinking;
  const atReview = step === 'review' && !isThinking;

  return (
    <div className="chat">
      <header className="hairline flex flex-none items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => router.push('/app')}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Goals
        </button>
        <h1 className="type-label t-secondary mx-auto pr-16">New goal</h1>
      </header>

      <div ref={scrollRef} className="chat-scroll">
        <div className="chat-col space-y-5 pb-8 pt-10">
          {turns.map((t) =>
            t.role === 'agent' ? (
              <p
                key={t.id}
                className="type-read turn-agent animate-entrance"
              >
                {renderText(t.text)}
              </p>
            ) : (
              <p key={t.id} className="type-body turn-user animate-entrance">
                {t.text}
              </p>
            )
          )}

          {isThinking && (
            <div className="animate-fade-in" aria-live="polite">
              <span className="dots" role="status">
                <span />
                <span />
                <span />
                <span className="sr-only">Thinking</span>
              </span>
            </div>
          )}

          {/* Live Streaming Roadmap Construction in Chat */}
          {step === 'review' && (
            <div className="panel animate-entrance mt-2 p-4">
              {isGeneratingRoadmap && (
                <LiveRoadmapBuilder
                  thinkingMessage={liveThinking}
                  phases={livePhases}
                  isComplete={isStreamComplete}
                  goalTitle={draft.prompt}
                />
              )}

              {!isGeneratingRoadmap && preview && (
                <div className="flex items-start gap-3">
                  <CategoryIcon
                    category={preview.category}
                    className="mt-0.5 h-4 w-4 flex-none"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="type-body font-medium">{preview.title}</p>
                    <p className="type-label mt-1">
                      {CATEGORY_LABEL[preview.category]} · {planSummary(preview)} ({preview.milestones.length} Dynamic Phases)
                    </p>
                    {draft.why && (
                      <p className="type-label t-tertiary mt-2 italic">
                        “{draft.why}”
                      </p>
                    )}
                    {preview.milestones.length > 0 && (
                      <div className="mt-3 space-y-2 border-t border-black/5 dark:border-white/5 pt-2.5">
                        <p className="type-eyebrow text-[11px]">Synthesized Phases:</p>
                        {preview.milestones.map((m, idx) => (
                          <div key={m.id || idx} className="text-xs t-secondary">
                            <span className="font-semibold text-black dark:text-white">
                              {m.title}:
                            </span>{' '}
                            <span>{m.description}</span>
                            <span className="text-[10px] font-mono ml-2 opacity-60">
                              ({m.tasks.length} action{m.tasks.length === 1 ? '' : 's'})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="composer">
        <div className="chat-col">
          {notice && <p className="type-label mb-2 px-1">{notice}</p>}

          {atReview ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={restart}
                disabled={isSaving || isGeneratingRoadmap}
              >
                Start over
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={create}
                disabled={isSaving || isGeneratingRoadmap || !preview}
              >
                {isSaving ? 'Creating…' : 'Create goal'}
              </button>
            </div>
          ) : (
            <>
              {chips.length > 0 && !isThinking && (
                <div className="stagger mb-2.5 flex flex-wrap gap-1.5">
                  {chips.map((chip) => (
                    <button
                      key={chip.value}
                      type="button"
                      className="chip"
                      data-suggested={
                        step === 'category' && chip.value === draft.category
                      }
                      onClick={() => send(chip.value)}
                    >
                      {step === 'category' && (
                        <CategoryIcon
                          category={chip.value as GoalCategory}
                          className="h-3.5 w-3.5"
                        />
                      )}
                      {chip.label}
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
                  className="composer-input type-body"
                  placeholder={placeholderFor(step)}
                  aria-label={placeholderFor(step)}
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
                  {isThinking ? (
                    <Sparkles className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span className="sr-only">Send</span>
                </button>
              </form>

              <p className="type-label t-tertiary mt-2 hidden items-center gap-1.5 px-1 sm:flex">
                <span className="kbd">⏎</span> to send
                <span aria-hidden="true">·</span>
                <span className="kbd">⇧⏎</span> for a new line
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
