'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * RouteCursor applies a bespoke vector cursor on the landing page only:
 * a precision arithmetic crosshair / decision target.
 *
 * The workspace and the auth pages get the platform's own cursors. A custom
 * bitmap is a costume on a surface where the pointer is doing real work: the
 * canvas needs grab, grabbing, crosshair over a port, and text over a rename
 * field to mean exactly what the platform says they mean, and the sign-in
 * form needs its I-beam over every field. A custom bitmap overrode all of
 * them with `!important` and left every one of those gestures unsignposted.
 */
export function RouteCursor() {
  const pathname = usePathname();

  useEffect(() => {
    document.documentElement.classList.remove('cursor-mode-crosshair');

    const isApp = pathname.startsWith('/space') || pathname.startsWith('/hub');
    const isAuth = pathname.startsWith('/sign-in') || pathname.startsWith('/sign-up');
    if (!isApp && !isAuth) {
      document.documentElement.classList.add('cursor-mode-crosshair');
    }
  }, [pathname]);

  return null;
}
