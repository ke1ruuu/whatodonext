'use client';

/**
 * 7:03 PM. Say it once.
 *
 * The goal types itself into the app's composer as you scroll, the agent
 * answers, and the plan arrives milestone by milestone — the same sixteen
 * actions the next scene will rank. Scroll back and the sentence un-types.
 */

import { useState } from 'react';
import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { SceneTime, useEvening } from './EveningContext';
import { Scene, span } from './Scene';
import { EVENING_START, type Task } from './evening';

const AGENT_REPLY = 'Three milestones, sixteen actions, in the order they have to happen. Here is the plan.';

function useChars(progress: MotionValue<number>, text: string, from: number, to: number): string {
  const count = (p: number) => Math.round(span(p, from, to) * text.length);
  const [n, setN] = useState(() => count(progress.get()));
  useMotionValueEvent(progress, 'change', (p) => {
    const next = count(p);
    setN((prev) => (prev === next ? prev : next));
  });
  return text.slice(0, n);
}

function PlanTask({
  task,
  index,
  total,
  progress,
}: {
  task: Task;
  index: number;
  total: number;
  progress: MotionValue<number>;
}) {
  const at = 0.5 + (index / total) * 0.4;
  const opacity = useTransform(progress, [at, at + 0.05], [0, 1]);
  const y = useTransform(progress, [at, at + 0.06], [10, 0]);
  return (
    <motion.li
      className={`lp-ms-task ${
        task.order > 3 ? 'hidden lg:block' : task.order > 1 ? 'hidden sm:block' : ''
      }`}
      style={{ opacity, y }}
    >
      <span className="block">{task.title}</span>
      <span className="lp-small lp-figure">{task.minutes} min</span>
    </motion.li>
  );
}

function Milestone({
  title,
  tasks,
  startIndex,
  progress,
}: {
  title: string;
  tasks: Task[];
  startIndex: number;
  progress: MotionValue<number>;
}) {
  const at = 0.46 + (startIndex / 16) * 0.4;
  const opacity = useTransform(progress, [at, at + 0.04], [0, 1]);
  return (
    <motion.div className="lp-ms-col" style={{ opacity }}>
      <div className="lp-ms-head">
        <span className="truncate">{title}</span>
        <span className="lp-small lp-figure">{tasks.length}</span>
      </div>
      <ul>
        {tasks.map((task, i) => (
          <PlanTask key={task.id} task={task} index={startIndex + i} total={16} progress={progress} />
        ))}
      </ul>
    </motion.div>
  );
}

function Window({ progress }: { progress: MotionValue<number> }) {
  const { evening } = useEvening();
  const goal = useChars(progress, evening.goal, 0.04, 0.26);
  const reply = useChars(progress, AGENT_REPLY, 0.3, 0.42);
  const bubbleOpacity = useTransform(progress, [0.02, 0.05], [0, 1]);
  const replyOpacity = useTransform(progress, [0.28, 0.31], [0, 1]);
  const lift = useTransform(progress, [0, 0.2], [40, 0]);
  // The window tilts up into place, like a screen being raised.
  const tilt = useTransform(progress, [0, 0.22], [16, 0]);

  const byMilestone = [1, 2, 3].map((m) => evening.tasks.filter((t) => t.milestone === m));
  let cursor = 0;

  return (
    <motion.div
      className="lp-window"
      style={{ y: lift, rotateX: tilt, transformPerspective: 1400, transformOrigin: '50% 100%' }}
      aria-hidden="true"
    >
      <div className="lp-window-bar">
        <span className="lp-small">New goal</span>
      </div>
      <div className="flex flex-col gap-3 p-4 sm:p-6">
        <p className="lp-small">What do you want to get done?</p>
        <motion.p className="lp-bubble" style={{ opacity: bubbleOpacity }}>
          {goal}
          {goal.length < evening.goal.length && <span className="lp-caret" />}
        </motion.p>
        <motion.p
          className="flex items-start gap-2 text-[0.9375rem] leading-snug"
          style={{ opacity: replyOpacity }}
        >
          <Sparkles className="mt-0.5 h-4 w-4 flex-none" />
          <span>{reply}</span>
        </motion.p>
        <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
          {byMilestone.map((tasks, i) => {
            const startIndex = cursor;
            cursor += tasks.length;
            return (
              <Milestone
                key={evening.milestones[i]}
                title={evening.milestones[i]}
                tasks={tasks}
                startIndex={startIndex}
                progress={progress}
              />
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}

export function IntakeScene() {
  const { evening } = useEvening();
  return (
    <Scene id="intake" length={2.6} clock={[EVENING_START + 1, EVENING_START + 3]} label="Say it once">
      {(progress) => <IntakeStage progress={progress} goal={evening.goal} />}
    </Scene>
  );
}

function IntakeStage({ progress, goal }: { progress: MotionValue<number>; goal: string }) {
  const copyOpacity = useTransform(progress, [0, 0.08], [0.0, 1]);
  const copyY = useTransform(progress, [0, 0.12], [30, 0]);
  return (
    <div className="lp-wrap grid w-full items-center gap-8 lg:grid-cols-12 lg:gap-14">
      <motion.div className="lg:col-span-4" style={{ opacity: copyOpacity, y: copyY }}>
        <h2 className="lp-h2 mb-5">
          <SceneTime at={EVENING_START + 1} />
          Say it once.
        </h2>
        <p className="lp-lede hidden sm:block">
          Type the goal the way you would say it. It asks at most a few questions, then writes
          the plan: milestones, actions in the order they have to happen, and steps small enough
          to start.
        </p>
        <p className="sr-only">
          Example goal: {goal}. The plan that comes back has three milestones and sixteen actions.
        </p>
      </motion.div>
      <div className="lg:col-span-8">
        <Window progress={progress} />
      </div>
    </div>
  );
}
