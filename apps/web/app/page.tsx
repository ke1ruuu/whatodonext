import type { Metadata } from 'next';
import { LandingNav } from '@/components/LandingNav';
import { MotionRoot } from '@/components/motion/primitives';
import { EveningProvider } from '@/components/landing/EveningContext';
import { Atmosphere } from '@/components/landing/Atmosphere';
import { HeroScene } from '@/components/landing/HeroScene';
import { IntakeScene } from '@/components/landing/IntakeScene';
import { FunnelScene } from '@/components/landing/FunnelScene';
import { FocusScene } from '@/components/landing/FocusScene';
import { ShippedScene } from '@/components/landing/ShippedScene';
import { WhoSection } from '@/components/landing/WhoSection';
import { Marquee } from '@/components/landing/Marquee';
import { Closing } from '@/components/landing/Closing';
import '@/components/landing/landing.css';

/**
 * The public page: one evening of work, and the scroll is its clock.
 *
 * 7:02 PM, two free hours and forty things you could do. The visitor picks
 * whose evening it is, watches one sentence become a plan, watches the plan
 * judged down to one action with the arithmetic showing, runs that action's
 * timer with their own scroll, and arrives at 9:30 with the work shipped and
 * tomorrow already decided. Every number on the way is computed from the same
 * example plan, and the time and energy controls are live.
 */

export const metadata: Metadata = {
  title: 'What To Do Next: two free hours, one next action',
  description:
    'Give it a goal in one sentence. It writes the plan, rules out what you cannot do tonight, and hands you the single action that fits the time and energy you have, with the arithmetic behind the pick.',
  openGraph: {
    title: 'What To Do Next: two free hours, one next action',
    description:
      'One goal in, one action out. Spend the evening shipping, not deciding.',
    type: 'website',
  },
};

export default function LandingPage() {
  return (
    <MotionRoot>
      <div className="lp-night lp-root">
        <EveningProvider>
          <Atmosphere />
          <LandingNav />
          <main>
            <HeroScene />
            <IntakeScene />
            <FunnelScene />
            <FocusScene />
            <ShippedScene />
            <WhoSection />
            <Marquee />
            <Closing />
          </main>
        </EveningProvider>
      </div>
    </MotionRoot>
  );
}
