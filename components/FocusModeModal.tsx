'use client';

import React, { useState, useEffect } from 'react';
import { Goal, TaskItem } from '@/types';
import { soundFX } from '@/lib/soundFX';
import { CategoryIcon } from '@/components/CategoryIcon';
import confetti from 'canvas-confetti';
import {
  X,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  Volume2,
  VolumeX,
  CloudRain,
  Waves,
  Coffee,
  Wind,
  Sparkles,
} from 'lucide-react';

interface FocusModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: TaskItem | null;
  goal: Goal | null;
  onCompleteTask: (taskId: string, focusMinutesSpent: number) => void;
}

export const FocusModeModal: React.FC<FocusModeModalProps> = ({
  isOpen,
  onClose,
  task,
  goal,
  onCompleteTask,
}) => {
  const defaultMinutes = task ? task.estimatedMinutes : 25;
  const [secondsRemaining, setSecondsRemaining] = useState(defaultMinutes * 60);
  const [isRunning, setIsRunning] = useState(true);
  const [ambientSound, setAmbientSound] = useState<'none' | 'whitenoise' | 'rain' | 'ocean' | 'cafe'>('none');
  const [ambientVolume, setAmbientVolume] = useState(0.4);
  const [scratchpadNote, setScratchpadNote] = useState('');
  const [totalSecondsFocused, setTotalSecondsFocused] = useState(0);

  // Timer interval
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isRunning && isOpen) {
      interval = setInterval(() => {
        setSecondsRemaining((prev) => {
          if (prev <= 1) {
            soundFX.playCelebration();
            return 0;
          }
          return prev - 1;
        });
        setTotalSecondsFocused((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRunning, isOpen]);

  // Handle ambient sound change
  const handleAmbientChange = (type: 'none' | 'whitenoise' | 'rain' | 'ocean' | 'cafe') => {
    soundFX.playClick();
    setAmbientSound(type);
    soundFX.setAmbientSound(type, ambientVolume);
  };

  const handleVolumeChange = (vol: number) => {
    setAmbientVolume(vol);
    if (ambientSound !== 'none') {
      soundFX.setAmbientSound(ambientSound, vol);
    }
  };

  const handleClose = () => {
    soundFX.stopAmbient();
    setIsRunning(false);
    onClose();
  };

  const handleCompleteAndAdvance = () => {
    if (!task) return;
    soundFX.playComplete();
    soundFX.stopAmbient();

    try {
      confetti({
        particleCount: 80,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#0071e3', '#10b981', '#f59e0b'],
      });
    } catch {}

    const minutesSpent = Math.max(1, Math.round(totalSecondsFocused / 60));
    onCompleteTask(task.id, minutesSpent);
    setIsRunning(false);
    onClose();
  };

  if (!isOpen || !task) return null;

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const totalDuration = task.estimatedMinutes * 60;
  const progressPercent = totalDuration > 0 ? ((totalDuration - secondsRemaining) / totalDuration) * 100 : 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 sm:p-10 bg-black text-white select-none animate-entrance">
      {/* Top Header */}
      <div className="w-full max-w-4xl flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-2 h-2 rounded-full bg-white animate-ping" />
          <span className="text-[11px] font-mono uppercase tracking-widest text-white font-bold">
            Zen Focus Mode
          </span>
          {goal && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-white font-medium px-2.5 py-1 rounded-full bg-white/10 ml-2 border border-white/20">
              <CategoryIcon category={goal.category} className="w-3.5 h-3.5 text-white" />
              <span>{goal.title}</span>
            </span>
          )}
        </div>

        <button
          onClick={handleClose}
          className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer border border-white/20"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Center Spotlight & Timer */}
      <div className="w-full max-w-2xl flex flex-col items-center text-center space-y-8 my-auto">
        {/* Task Focus Pill */}
        <div className="space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/10 text-white text-[11px] font-mono font-bold uppercase tracking-wider border border-white/20">
            <Sparkles className="w-3.5 h-3.5 text-white" />
            <span>Current Mission</span>
          </div>

          <h2 className="type-headline font-display text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white max-w-xl leading-tight">
            {task.title}
          </h2>

          {task.description && (
            <p className="type-body text-xs sm:text-sm text-white/80 max-w-lg mx-auto leading-relaxed font-medium">
              {task.description}
            </p>
          )}
        </div>

        {/* Minimalist Digital Timer — Very Large Display */}
        <div className="relative flex flex-col items-center">
          <div className="text-7xl sm:text-9xl font-extralight tracking-tighter text-white font-mono">
            {formattedTime}
          </div>

          {/* Progress Line */}
          <div className="w-48 sm:w-64 h-1 bg-white/20 rounded-full mt-6 overflow-hidden">
            <div
              className="h-full bg-white transition-all duration-1000"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Timer Action Controls */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => {
              soundFX.playClick();
              setSecondsRemaining(task.estimatedMinutes * 60);
              setIsRunning(false);
            }}
            title="Reset timer"
            className="p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all active:scale-95 cursor-pointer border border-white/20"
          >
            <RotateCcw className="w-5 h-5" />
          </button>

          <button
            onClick={() => {
              soundFX.playClick();
              setIsRunning(!isRunning);
            }}
            className="w-16 h-16 rounded-full bg-white text-black hover:bg-neutral-200 flex items-center justify-center shadow-xl shadow-white/10 transition-all active:scale-95 cursor-pointer"
          >
            {isRunning ? <Pause className="w-6 h-6 fill-current" /> : <Play className="w-6 h-6 fill-current ml-1" />}
          </button>

          <button
            onClick={handleCompleteAndAdvance}
            className="flex items-center gap-2 px-6 py-3.5 rounded-full bg-white text-black hover:bg-neutral-200 font-bold text-xs sm:text-sm shadow-lg shadow-white/20 transition-all active:scale-95 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Complete & Advance</span>
          </button>
        </div>

        {/* Ambient Soundscapes */}
        <div className="pt-2 flex flex-col items-center gap-3">
          <div className="flex items-center gap-2 bg-white/10 p-1 rounded-2xl border border-white/20">
            {[
              { id: 'none', label: 'Mute', icon: VolumeX },
              { id: 'rain', label: 'Rain', icon: CloudRain },
              { id: 'ocean', label: 'Ocean', icon: Waves },
              { id: 'cafe', label: 'Cafe', icon: Coffee },
              { id: 'whitenoise', label: 'Flow', icon: Wind },
            ].map((amb) => {
              const Icon = amb.icon;
              const isSelected = ambientSound === amb.id;
              return (
                <button
                  key={amb.id}
                  onClick={() => handleAmbientChange(amb.id as 'none' | 'whitenoise' | 'rain' | 'ocean' | 'cafe')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-white text-black shadow-xs'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{amb.label}</span>
                </button>
              );
            })}
          </div>

          {ambientSound !== 'none' && (
            <div className="flex items-center gap-2 text-xs text-white">
              <Volume2 className="w-3.5 h-3.5 text-white" />
              <input
                type="range"
                min="0.05"
                max="1"
                step="0.05"
                value={ambientVolume}
                onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                className="w-24 accent-white cursor-pointer"
              />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Scratchpad / Quick Notes */}
      <div className="w-full max-w-xl">
        <div className="relative">
          <textarea
            value={scratchpadNote}
            onChange={(e) => setScratchpadNote(e.target.value)}
            placeholder="Focus Scratchpad — Jot rapid thoughts or blockers here..."
            rows={1}
            className="w-full px-4 py-2.5 rounded-2xl bg-white/10 border border-white/20 text-xs text-white placeholder:text-white/50 outline-none focus:ring-1 focus:ring-white transition-all resize-none text-center font-medium"
          />
        </div>
      </div>
    </div>
  );
};

