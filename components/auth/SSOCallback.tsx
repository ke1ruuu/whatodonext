'use client';

/**
 * Where GitHub and Google send people back to.
 *
 * Clerk's callback does the work — it finishes the sign-in or sign-up,
 * transfers between the two when the account turns out to exist (or not),
 * and activates the session. This page only has to look like the rest of the
 * door while that happens, and name where anything unfinished goes: back into
 * our own flows, never to a Clerk-drawn screen.
 */

import { AuthenticateWithRedirectCallback } from '@clerk/nextjs';
import { AuthShell } from './AuthShell';
import { APP_HOME } from './constants';

export function SSOCallback({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  return (
    <AuthShell
      mode={mode}
      stepKey="callback"
      question="Almost there."
      sub="Finishing up with your provider. This takes a second."
      after={
        <div className="au-captcha">
          <AuthenticateWithRedirectCallback
            signInUrl="/sign-in"
            signUpUrl="/sign-up"
            firstFactorUrl="/sign-in/continue"
            secondFactorUrl="/sign-in/continue"
            resetPasswordUrl="/sign-in/continue"
            continueSignUpUrl="/sign-up/continue"
            signInForceRedirectUrl={APP_HOME}
            signUpForceRedirectUrl={APP_HOME}
          />
        </div>
      }
    />
  );
}
