'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * RouteCursor applies bespoke, branded vector cursors depending on route:
 * - / (landing page): Precision arithmetic crosshair / decision target cursor
 * - /sign-in & /sign-up (authentication): Sleek passkey / authentication cursor
 *
 * The workspace gets the platform's own cursors. A drafting-pencil pointer is
 * a costume on a surface where the pointer is doing real work: the canvas needs
 * grab, grabbing, crosshair over a port, and text over a rename field to mean
 * exactly what the platform says they mean. A custom bitmap overrode all four
 * with `!important` and left every one of those gestures unsignposted.
 */
export function RouteCursor() {
  const pathname = usePathname();

  useEffect(() => {
    // Clean previous cursor classes
    document.documentElement.classList.remove(
      'cursor-mode-crosshair',
      'cursor-mode-auth'
    );

    if (pathname.startsWith('/sign-in') || pathname.startsWith('/sign-up')) {
      document.documentElement.classList.add('cursor-mode-auth');
    } else if (!pathname.startsWith('/space') && !pathname.startsWith('/hub')) {
      // Default / Landing page
      document.documentElement.classList.add('cursor-mode-crosshair');
    }
  }, [pathname]);

  return null;
}
