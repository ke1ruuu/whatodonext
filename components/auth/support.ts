'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isClerkAPIResponseError } from '@clerk/nextjs/errors';
import { APP_HOME, PASSWORD_MIN } from './constants';

export { APP_HOME, PASSWORD_MIN };

export interface Problem {
  message: string;
  /** Clerk's error code, when the API gave one. */
  code?: string;
  /** The form field the API blamed, in Clerk's snake_case (`email_address`). */
  field?: string;
  action?: { label: string; href?: string; onClick?: () => void };
}

/* Clerk's messages are written for every app at once. These are the ones a
   person hits in this flow, said in this product's voice: what went wrong and
   what to do about it. Anything unlisted falls through to Clerk's own long
   message, which is at least specific. */
const COPY: Record<string, string> = {
  form_identifier_not_found: 'There’s no account with that email or username.',
  form_password_incorrect: 'That password isn’t right.',
  form_password_pwned:
    'This password has turned up in a data breach, so it can’t be used here. Choose a different one.',
  form_password_length_too_short: `Use at least ${PASSWORD_MIN} characters.`,
  form_password_validation_failed: 'That password isn’t right.',
  form_code_incorrect: 'That code doesn’t match. Check the most recent email and try again.',
  verification_expired: 'That code has expired. Send a new one.',
  verification_failed: 'Too many wrong codes. Send a new one.',
  form_username_invalid_character: 'Use only letters, numbers, - and _.',
  form_username_invalid_length: 'Use between 4 and 64 characters.',
  strategy_for_user_invalid: 'This account doesn’t sign in that way.',
  too_many_requests: 'Too many attempts. Wait a minute, then try again.',
  captcha_invalid: 'We couldn’t confirm you’re a person. Reload the page and try again.',
  captcha_unavailable: 'We couldn’t load the bot check. Reload the page and try again.',
  session_exists: 'You’re already signed in.',
};

export function explain(error: unknown): Problem {
  const api = isClerkAPIResponseError(error) ? error.errors[0] : undefined;
  const code = api?.code ?? (error as { code?: string } | null)?.code;
  const field = api?.meta?.paramName as string | undefined;

  if (!api && error instanceof TypeError) {
    return { message: 'Couldn’t reach the server. Check your connection and try again.' };
  }

  return {
    code,
    field,
    message:
      (code && COPY[code]) ||
      api?.longMessage ||
      api?.message ||
      'Something went wrong on our side. Try again in a moment.',
  };
}

/** A passkey prompt the person dismissed is a choice, not an error. */
export function isCancelled(problem: Problem) {
  const code = problem.code ?? '';
  return /cancel|abort|not_allowed/i.test(code);
}

/** Hand a finished session to the app, the way Clerk asks: through
 *  `decorateUrl`, which may turn the destination into an absolute URL when
 *  Safari needs its cookies refreshed. */
export function useEnterApp() {
  const router = useRouter();
  return useCallback(
    ({ decorateUrl }: { decorateUrl: (url: string) => string }) => {
      const url = decorateUrl(APP_HOME);
      if (url.startsWith('http')) window.location.href = url;
      else router.push(url);
    },
    [router]
  );
}

/** Seconds until a code may be sent again. */
export function useCooldown(seconds = 30) {
  const [left, setLeft] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const start = useCallback(() => {
    setLeft(seconds);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setLeft((s) => {
        if (s <= 1 && timer.current) {
          clearInterval(timer.current);
          timer.current = null;
        }
        return Math.max(0, s - 1);
      });
    }, 1000);
  }, [seconds]);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    []
  );

  return [left, start] as const;
}

export function formatWait(seconds: number) {
  return `0:${String(seconds).padStart(2, '0')}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const looksLikeEmail = (value: string) => EMAIL.test(value.trim());
