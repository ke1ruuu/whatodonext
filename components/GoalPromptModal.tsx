'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Goal, GoalCategory, Milestone } from '@/types';
import { createManualGoal } from '@/lib/goalDecomposer';
import { generateAIRoadmapAction } from '@/app/actions/ai';
import { verifyGoalPromptAction } from '@/app/actions/interview';
import { LiveRoadmapBuilder } from '@/components/LiveRoadmapBuilder';
import { soundFX } from '@/lib/soundFX';
import { CategoryIcon } from '@/components/CategoryIcon';
import confetti from 'canvas-confetti';
import {
  Sparkles,
  X,
  Mic,
  MicOff,
  ArrowRight,
  Plus,
  Wand2,
  AlertCircle,
} from 'lucide-react';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface GoalPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateGoal: (goal: Goal) => void;
}

export const GoalPromptModal: React.FC<GoalPromptModalProps> = ({
  isOpen,
  onClose,
  onCreateGoal,
}) => {
  const [mode, setMode] = useState<'smart' | 'manual'>('smart');
  const [prompt, setPrompt] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [whyStatement, setWhyStatement] = useState('');
  const [initialMilestone, setInitialMilestone] = useState('');
  const [initialTask, setInitialTask] = useState('');
  const [category, setCategory] = useState<GoalCategory>('tech');
  const [targetDays, setTargetDays] = useState<number>(14);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [promptError, setPromptError] = useState<string | null>(null);

  // Live progressive streaming state
  const [liveThinking, setLiveThinking] = useState('Analyzing goal scope & requirements...');
  const [livePhases, setLivePhases] = useState<Milestone[]>([]);
  const [isStreamComplete, setIsStreamComplete] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Escape closes dialog
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGenerating) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, isGenerating]);

  // Voice recognition setup
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const windowWithSpeech = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      };
      const SpeechRecognition =
        windowWithSpeech.SpeechRecognition || windowWithSpeech.webkitSpeechRecognition;

      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = 'en-US';

        recognition.onresult = (event) => {
          const transcript = event.results[0][0].transcript;
          if (mode === 'smart') {
            setPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
          } else {
            setCustomTitle((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
          setIsListening(false);
          soundFX.playPop();
        };

        recognition.onerror = () => {
          setIsListening(false);
          setSpeechError('Microphone access denied or unsupported.');
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
      }
    }
  }, [mode]);

  const toggleSpeech = () => {
    if (!recognitionRef.current) {
      setSpeechError('Speech recognition is not supported in this browser.');
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      setSpeechError(null);
      try {
        recognitionRef.current.start();
        setIsListening(true);
        soundFX.playClick();
      } catch {
        setIsListening(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'smart' && !prompt.trim()) return;
    if (mode === 'manual' && !customTitle.trim()) return;

    setPromptError(null);
    setLivePhases([]);
    setIsStreamComplete(false);

    if (mode === 'manual') {
      soundFX.playCelebration();
      const newGoal = createManualGoal(
        customTitle.trim(),
        category,
        targetDays,
        `Custom goal: ${customTitle.trim()}`,
        whyStatement.trim() || undefined,
        initialMilestone.trim() || undefined,
        initialTask.trim() || undefined
      );
      onCreateGoal(newGoal);
      onClose();
      return;
    }

    // Smart AI Mode with Live Streaming Construction
    if (prompt.trim().length < 3) {
      setPromptError('Please enter a goal description (e.g. "Run a 10km race in 4 weeks" or "Build an iOS app").');
      return;
    }

    setIsGenerating(true);
    setLiveThinking(`Deconstructing "${prompt.trim()}" across dynamic phases...`);

    try {
      // Direct stream generation via SSE endpoint
      const response = await fetch('/api/ai/roadmap-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          category,
          targetDays,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error('Streaming failed, falling back');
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

      // If stream finished with final goal
      if (finalizedGoal) {
        setTimeout(() => {
          onCreateGoal(finalizedGoal!);
          setPrompt('');
          setCustomTitle('');
          setWhyStatement('');
          setInitialMilestone('');
          setInitialTask('');
          setPromptError(null);

          try {
            confetti({
              particleCount: 75,
              spread: 75,
              origin: { y: 0.6 },
              colors: ['#1d1d1f', '#6e6e73', '#86868b', '#d2d2d7'],
            });
          } catch {}

          setIsGenerating(false);
          onClose();
        }, 800);
      } else {
        // Fallback directly to server action
        const directGoal = await generateAIRoadmapAction(
          prompt.trim(),
          category,
          targetDays
        );
        onCreateGoal(directGoal);
        setIsGenerating(false);
        onClose();
      }
    } catch (err) {
      console.warn('Streaming error, using direct action fallback:', err);
      try {
        const directGoal = await generateAIRoadmapAction(prompt.trim(), category, targetDays);
        onCreateGoal(directGoal);
        onClose();
      } catch (directErr) {
        console.error('Goal creation failed:', directErr);
      } finally {
        setIsGenerating(false);
      }
    }
  };

  if (!isOpen) return null;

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
      aria-label="Create a goal"
    >
      <div className="glass-modal sheet-split animate-entrance relative w-full max-w-2xl">
        {/* Header */}
        <div className="hairline flex shrink-0 items-start justify-between px-6 pb-4 pt-6 pr-14 sm:px-8 sm:pt-7">
          <div>
            <h2 className="type-title">New Goal</h2>
            <p className="type-label mt-1">
              {isGenerating
                ? 'Watch the AI Architect construct your custom roadmap in real time.'
                : 'Decompose from a natural ambition or build custom milestones from scratch.'}
            </p>
          </div>
          <button
            onClick={() => {
              if (!isGenerating) {
                soundFX.playClick();
                onClose();
              }
            }}
            disabled={isGenerating}
            className="btn-icon absolute right-4 top-4"
            title="Close (esc)"
          >
            <X className="w-4 h-4" />
            <span className="sr-only">Close</span>
          </button>
        </div>

        {/* Mode Selector Tabs (Hidden during generation) */}
        {!isGenerating && (
          <div className="px-6 pt-3 sm:px-8">
            <div className="segmented w-full">
              <button
                type="button"
                aria-pressed={mode === 'smart'}
                onClick={() => {
                  soundFX.playClick();
                  setMode('smart');
                }}
                className="flex-1 flex items-center justify-center gap-1.5 py-1.5"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Smart AI Architect</span>
              </button>
              <button
                type="button"
                aria-pressed={mode === 'manual'}
                onClick={() => {
                  soundFX.playClick();
                  setMode('manual');
                }}
                className="flex-1 flex items-center justify-center gap-1.5 py-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Custom Goal</span>
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="sheet-body space-y-5 px-6 py-5 sm:px-8">
            {isGenerating ? (
              /* Live Real-time Visual Construction View */
              <LiveRoadmapBuilder
                thinkingMessage={liveThinking}
                phases={livePhases}
                isComplete={isStreamComplete}
                goalTitle={prompt}
              />
            ) : mode === 'smart' ? (
              /* Smart Prompt Input with Voice */
              <div className="relative">
                <label className="type-eyebrow mb-1.5 block">
                  Goal Ambition (What do you want to accomplish?)
                </label>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g. Complete a 20km outdoor endurance run in 6 weeks..."
                  rows={3}
                  autoFocus
                  className="w-full p-4 rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 transition-smooth resize-none font-medium"
                />

                {/* Voice Dictation Button */}
                <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleSpeech}
                    title={isListening ? 'Stop listening' : 'Dictate with Voice'}
                    className={`p-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-smooth active-scale cursor-pointer ${
                      isListening
                        ? 'bg-[var(--fg)] text-[var(--bg)] animate-pulse shadow-md'
                        : 'bg-white dark:bg-black/60 text-black dark:text-white hover:bg-white/90 dark:hover:bg-black/70 shadow-xs'
                    }`}
                  >
                    {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    <span className="text-[11px] hidden xs:inline">{isListening ? 'Listening...' : 'Voice'}</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Manual Custom Goal Inputs */
              <div className="space-y-4">
                <div>
                  <label className="type-eyebrow mb-1.5 block">Goal Title</label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="e.g. Write Q3 Product Strategy Document"
                    autoFocus
                    className="w-full p-3.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 font-medium"
                  />
                </div>

                <div>
                  <label className="type-eyebrow mb-1.5 block">Motivation / Why Statement (Optional)</label>
                  <input
                    type="text"
                    value={whyStatement}
                    onChange={(e) => setWhyStatement(e.target.value)}
                    placeholder="e.g. Align executive team on engineering roadmap"
                    className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 font-medium"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="type-eyebrow mb-1.5 block">First Milestone (Optional)</label>
                    <input
                      type="text"
                      value={initialMilestone}
                      onChange={(e) => setInitialMilestone(e.target.value)}
                      placeholder="e.g. Phase 1: Research & Discovery"
                      className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 font-medium"
                    />
                  </div>
                  <div>
                    <label className="type-eyebrow mb-1.5 block">First Action Item (Optional)</label>
                    <input
                      type="text"
                      value={initialTask}
                      onChange={(e) => setInitialTask(e.target.value)}
                      placeholder="e.g. Gather user interview feedback"
                      className="w-full p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-sm text-black dark:text-white placeholder:text-black/40 dark:placeholder:text-white/40 outline-none focus:border-black/30 font-medium"
                    />
                  </div>
                </div>
              </div>
            )}

            {speechError && (
              <p className="text-xs text-[var(--fg)] pl-1">{speechError}</p>
            )}

            {promptError && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2 animate-fade-in">
                <AlertCircle className="w-4 h-4 flex-none mt-0.5 text-amber-600 dark:text-amber-400" />
                <span className="font-medium">{promptError}</span>
              </div>
            )}

            {/* Category & Timeframe Controls (Hidden during generation) */}
            {!isGenerating && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Category selector */}
                <div>
                  <label className="type-eyebrow mb-2 block">
                    Domain / Category
                  </label>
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

                {/* Target Timeframe selector */}
                <div>
                  <label className="type-eyebrow mb-2 block">
                    Target Horizon
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { label: '7 Days', days: 7 },
                      { label: '14 Days', days: 14 },
                      { label: '30 Days', days: 30 },
                      { label: '60 Days', days: 60 },
                    ].map((item) => {
                      const isSelected = targetDays === item.days;
                      return (
                        <button
                          key={item.days}
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            setTargetDays(item.days);
                          }}
                          className={`py-2 px-1 rounded-xl text-xs font-semibold transition-smooth active-scale cursor-pointer text-center ${
                            isSelected
                              ? 'bg-black dark:bg-white text-white dark:text-black shadow-xs'
                              : 'bg-black/[0.03] dark:bg-white/[0.05] text-black/70 dark:text-white/70 hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          {!isGenerating && (
            <div className="hairline-t flex shrink-0 items-center justify-end gap-2 px-6 py-4 sm:px-8">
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
                disabled={
                  (mode === 'smart' && !prompt.trim()) ||
                  (mode === 'manual' && !customTitle.trim())
                }
                className="btn btn-primary btn-sm"
              >
                {mode === 'smart' ? (
                  <>
                    <span>Construct Roadmap</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span>Create Goal</span>
                    <Plus className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
