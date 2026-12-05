'use client';

/**
 * The landing page's bar.
 *
 * Transparent over the hero, where the big clock is the time; once the hero
 * is behind you it gathers into a floating pill and takes the clock over, so
 * the evening's time stays in view for the rest of the story. No appearance
 * switch here: the landing is night by design, and the app it opens follows
 * the machine.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { UserButton, useAuth } from '@clerk/nextjs';
import { AnimatePresence, motion } from 'framer-motion';
import { Moon } from 'lucide-react';
import { ClockText } from '@/components/landing/EveningContext';
import { EASE } from '@/components/motion/primitives';

const LINKS = [
  { href: '#intake', label: 'Tonight' },
  { href: '#pick', label: 'How it picks' },
  { href: '#focus', label: 'Focus' },
  { href: '#who', label: 'Who it’s for' },
];

export function LandingNav() {
  const { isLoaded, isSignedIn } = useAuth();
  const [floating, setFloating] = useState(false);
  const [pastHero, setPastHero] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setFloating(window.scrollY > 24);
      setPastHero(window.scrollY > window.innerHeight * 0.6);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="lp-nav">
      <header className="lp-nav-bar" data-floating={floating}>
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          {/* The mark: three rules, one solid. Everything is a queue; one thing is next. */}
          <span aria-hidden="true" className="flex h-4 w-4 flex-none flex-col justify-center gap-[3px]">
            <span className="block h-[2px] w-full rounded-full bg-current" />
            <span className="block h-[2px] w-1/2 rounded-full bg-current opacity-30" />
            <span className="block h-[2px] w-3/4 rounded-full bg-current opacity-30" />
          </span>
          <span className="text-sm font-semibold tracking-tight sm:text-base">What To Do Next</span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Sections">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className="btn btn-ghost btn-sm rounded-full text-xs">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <AnimatePresence>
            {pastHero && (
              <motion.span
                className="lp-nav-clock mr-1 hidden items-center gap-1.5 sm:flex"
                initial={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
                transition={{ duration: 0.4, ease: EASE }}
                aria-hidden="true"
              >
                <Moon className="h-3.5 w-3.5" />
                <ClockText />
              </motion.span>
            )}
          </AnimatePresence>

          {isLoaded && isSignedIn ? (
            <>
              <Link href="/space" className="btn btn-primary btn-sm rounded-full">
                Open app
              </Link>
              <span className="ml-1 flex items-center">
                <UserButton appearance={{ elements: { avatarBox: { width: '1.75rem', height: '1.75rem' } } }} />
              </span>
            </>
          ) : (
            <>
              <Link href="/sign-in" className="btn btn-ghost btn-sm rounded-full">
                Sign in
              </Link>
              <Link href="/sign-up" className="btn btn-primary btn-sm rounded-full">
                Start free
              </Link>
            </>
          )}
        </div>
      </header>
    </div>
  );
}
