'use client';

/**
 * The landing page's calls to action, in both states.
 *
 * Redirects visitors directly to dedicated authentication routes (/sign-up, /sign-in).
 *
 * The primary door carries `.cta-shine`: a slow travelling highlight in the
 * button's own text colour, so it reads as light crossing a solid object rather
 * than as a second hue arriving on the page.
 */

import Link from 'next/link';
import { useAuth } from '@clerk/nextjs';
import { ArrowRight } from 'lucide-react';

export function LandingCta({ variant }: { variant: 'hero' | 'close' }) {
  const { isLoaded, isSignedIn } = useAuth();

  if (isLoaded && isSignedIn) {
    return (
      <>
        <Link href="/space" className="btn btn-primary cta-shine">
          Open your goals
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        {variant === 'close' && (
          <Link href="/space/new" className="btn btn-outline">
            Add a goal
          </Link>
        )}
      </>
    );
  }

  return (
    <>
      <Link href="/sign-up" className="btn btn-primary cta-shine">
        Start with one goal
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      {variant === 'close' && (
        <Link href="/sign-in" className="btn btn-outline">
          I have an account
        </Link>
      )}
    </>
  );
}
