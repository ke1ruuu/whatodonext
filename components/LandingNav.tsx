'use client';

/**
 * The landing page's navigation bar.
 *
 * Starts as a full-width default navigation bar at the top of the page,
 * and smoothly morphs into a centered, floating pill with rounded borders,
 * padding, and frosted glass backdrop as the user scrolls down.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import { UserButton, useAuth } from '@clerk/nextjs';
import { Moon, Sun } from 'lucide-react';
import { originOf, runThemeTransition } from '@/lib/themeTransition';

const LINKS = [
  { href: '#ledger', label: 'How it decides' },
  { href: '#movements', label: 'The loop' },
  { href: '#inventory', label: "What's in it" },
];

const DARK_QUERY = '(prefers-color-scheme: dark)';

function subscribeToOsAppearance(onChange: () => void) {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function LandingNav() {
  const { isLoaded, isSignedIn } = useAuth();
  const [isScrolled, setIsScrolled] = useState(false);

  // Scroll listener for dynamic morphing
  useEffect(() => {
    const handleScroll = () => {
      const offset = window.scrollY;
      setIsScrolled(offset > 24);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const osPrefersDark = useSyncExternalStore(
    subscribeToOsAppearance,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false
  );

  const [override, setOverride] = useState<boolean | null>(null);
  const isDark = override ?? osPrefersDark;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  /* The switch does not flip the page, it opens the new appearance out of
     itself. Everything the sweep needs — the class on <html> and the icon in
     the button — has to be true before the browser takes its picture, so both
     are set inside the callback and the React half is flushed. The effect
     above then re-runs with the value it already has, which is a no-op. */
  const toggleAppearance = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      const next = !isDark;
      const origin = originOf(event.currentTarget);

      runThemeTransition(origin, () => {
        document.documentElement.classList.toggle('dark', next);
        flushSync(() => setOverride(next));
      });
    },
    [isDark]
  );

  return (
    <div
      className={`sticky top-0 z-30 flex w-full justify-center pointer-events-none transition-all duration-300 ease-out ${
        isScrolled ? 'px-3 pt-3 sm:px-6 sm:pt-4' : 'px-0 pt-0'
      }`}
    >
      <header
        className={`pointer-events-auto flex items-center justify-between gap-3 transition-all duration-300 ease-out ${
          isScrolled
            ? 'w-full max-w-4xl rounded-full border border-black/10 dark:border-white/15 bg-[var(--bg)]/80 dark:bg-[var(--bg)]/80 backdrop-blur-xl px-4 sm:px-6 py-2 shadow-lg shadow-black/5 dark:shadow-black/30'
            : 'w-full max-w-full rounded-none border-b border-black/[0.08] dark:border-white/[0.08] bg-[var(--bg)]/95 dark:bg-[var(--bg)]/95 backdrop-blur-md px-4 sm:px-8 py-2 shadow-none'
        }`}
        style={{ minHeight: '3.25rem' }}
      >
        <Link href="/" className="type-title flex items-center gap-2.5 pl-1 shrink-0">
          {/* The mark: two rules, one solid. Everything is a queue; one thing is next. */}
          <span
            aria-hidden="true"
            className="flex h-4 w-4 flex-none flex-col justify-center gap-[3px]"
          >
            <span className="block h-[2px] w-full rounded-full bg-current" />
            <span className="block h-[2px] w-1/2 rounded-full bg-current opacity-30" />
            <span className="block h-[2px] w-3/4 rounded-full bg-current opacity-30" />
          </span>
          <span className="font-semibold text-sm sm:text-base tracking-tight">
            What To Do Next
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Sections">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className="btn btn-ghost btn-sm rounded-full text-xs">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            className="btn-icon rounded-full"
            data-theme-toggle
            onClick={toggleAppearance}
            aria-pressed={isDark}
            title={isDark ? 'Switch to light' : 'Switch to dark'}
          >
            {isDark ? (
              <span key="sun" className="theme-icon-swap">
                <Sun className="h-4 w-4" aria-hidden="true" />
              </span>
            ) : (
              <span key="moon" className="theme-icon-swap">
                <Moon className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <span className="sr-only">{isDark ? 'Switch to light' : 'Switch to dark'}</span>
          </button>

          {isLoaded && isSignedIn ? (
            <>
              <Link href="/space" className="btn btn-primary btn-sm rounded-full">
                Open app
              </Link>
              <span className="ml-1 flex items-center">
                <UserButton
                  appearance={{
                    elements: {
                      avatarBox: { width: '1.75rem', height: '1.75rem' },
                    },
                  }}
                />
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
