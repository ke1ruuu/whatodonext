'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * RouteCursor applies bespoke, branded vector cursors depending on route:
 * - /app & /hub (authenticated workspace): Architect / Drafting Pencil cursor
 * - / (landing page): Precision arithmetic crosshair / decision target cursor
 * - /sign-in & /sign-up (authentication): Sleek passkey / authentication cursor
 */
export function RouteCursor() {
  const pathname = usePathname();

  useEffect(() => {
    // Clean previous cursor classes
    document.documentElement.classList.remove(
      'cursor-mode-pencil',
      'cursor-mode-crosshair',
      'cursor-mode-auth'
    );

    if (pathname.startsWith('/app') || pathname.startsWith('/hub')) {
      document.documentElement.classList.add('cursor-mode-pencil');
    } else if (pathname.startsWith('/sign-in') || pathname.startsWith('/sign-up')) {
      document.documentElement.classList.add('cursor-mode-auth');
    } else {
      // Default / Landing page
      document.documentElement.classList.add('cursor-mode-crosshair');
    }
  }, [pathname]);

  return null;
}
