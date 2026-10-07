'use client';

/**
 * Creating an account, one question at a time.
 *
 * Email, username and password are gathered on this side and sent together
 * (`signUp.password`), because that is the one call Clerk makes whole. When
 * Clerk turns an answer down, the flow walks back to the question that answer
 * belongs to and says why there — a taken username is a problem with the
 * username question, not with the password you happened to be looking at.
 * Then one code by email, and you are in.
 *
 * `resume` is the other door: an account started with GitHub or Google that
 * still needs a username comes back here from the SSO callback and is asked
 * only that.
 */

import { useCallback, useState } from 'react';
import { useAuth, useSignUp } from '@clerk/nextjs';
import { AuthShell, type RailStop } from './AuthShell';
import { AuthField, CodeField, Continue, LengthMeter, Minor, MinorButton } from './fields';
import { GitHubMark, GoogleMark, ProviderRow } from './providers';
import {
  APP_HOME,
  PASSWORD_MIN,
  explain,
  formatWait,
  looksLikeEmail,
  useCooldown,
  useEnterApp,
  type Problem,
} from './support';

type Step = 'email' | 'username' | 'password' | 'code' | 'done';

const ORDER: Exclude<Step, 'done'>[] = ['email', 'username', 'password', 'code'];

const ASK: Record<Step, string> = {
  email: 'What’s your email?',
  username: 'Pick a username.',
  password: 'Now a password.',
  code: 'Check your inbox.',
  done: 'You’re in.',
};

const STOP: Record<Exclude<Step, 'done'>, string> = {
  email: 'Email',
  username: 'Username',
  password: 'Password',
  code: 'Email code',
};

export function SignUpFlow({ initialEmail = '', resume = false }: { initialEmail?: string; resume?: boolean }) {
  const { signUp } = useSignUp();
  const { isLoaded } = useAuth();

  if (!resume) return <Flow initialEmail={initialEmail} connected={null} />;

  // Back from GitHub or Google with an account that still needs a username:
  // wait until Clerk can say so, then ask only that.
  if (!isLoaded) {
    return <AuthShell mode="sign-up" stepKey="resume" question="Almost there." sub="Picking up where your provider left off." />;
  }
  const needsUsername = signUp.status === 'missing_requirements' && signUp.missingFields.includes('username');
  return <Flow initialEmail="" connected={needsUsername ? signUp.emailAddress || 'Connected' : null} />;
}

function Flow({ initialEmail, connected }: { initialEmail: string; connected: string | null }) {
  const { signUp } = useSignUp();
  const enterApp = useEnterApp();

  const [step, setStep] = useState<Step>(connected ? 'username' : 'email');
  const [email, setEmail] = useState(initialEmail);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nudge, setNudge] = useState(0);
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<string | null>(null);
  const [wait, startWait] = useCooldown();

  const fail = useCallback((next: Problem) => {
    setProblem(next);
    setNotice(null);
    setNudge((n) => n + 1);
  }, []);

  const move = (next: Step) => {
    setProblem(null);
    setNotice(null);
    setCode('');
    setStep(next);
  };

  /** Back to the question an answer belongs to, with Clerk's reason under it. */
  const rewind = (to: Step, reason: Problem) => {
    setStep(to);
    fail(reason);
  };

  const finish = async () => {
    setStep('done');
    setProblem(null);
    const { error } = await signUp.finalize({ navigate: enterApp });
    if (error) rewind(connected ? 'username' : 'password', explain(error));
  };

  /* --- answers ----------------------------------------------------------- */

  const submitEmail = async () => {
    const value = email.trim();
    if (!value) return fail({ message: 'Enter your email address.' });
    if (!looksLikeEmail(value)) return fail({ message: 'That doesn’t look like an email address.' });
    move('username');
  };

  const submitUsername = async () => {
    const value = username.trim();
    if (value.length < 4) return fail({ message: 'Use at least 4 characters.' });
    if (value.length > 64) return fail({ message: 'Use 64 characters or fewer.' });
    if (/^\d+$/.test(value)) return fail({ message: 'Add at least one letter. Usernames can’t be only numbers.' });
    if (!connected) return move('password');

    setBusy(true);
    const { error } = await signUp.update({ username: value });
    if (error) {
      setBusy(false);
      const next = explain(error);
      if (next.code === 'form_identifier_exists') next.message = 'That username is taken. Try another.';
      return fail(next);
    }
    if (signUp.status === 'complete') await finish();
    else fail({ message: 'Your account still needs something we can’t ask for here. Try signing up with email.' });
    setBusy(false);
  };

  const sendCode = async () => {
    const { error } = await signUp.verifications.sendEmailCode();
    if (error) return fail(explain(error));
    startWait();
    move('code');
  };

  const submitPassword = async () => {
    if (password.length < PASSWORD_MIN) {
      return fail({ message: `Use at least ${PASSWORD_MIN} characters. You have ${password.length}.` });
    }
    setBusy(true);
    const { error } = await signUp.password({
      emailAddress: email.trim(),
      username: username.trim(),
      password,
    });
    if (error) {
      setBusy(false);
      const next = explain(error);
      if (next.field === 'email_address') {
        if (next.code === 'form_identifier_exists') {
          next.message = 'That email already has an account.';
          next.action = { label: 'Sign in instead', href: `/sign-in?identifier=${encodeURIComponent(email.trim())}` };
        }
        return rewind('email', next);
      }
      if (next.field === 'username') {
        if (next.code === 'form_identifier_exists') next.message = 'That username is taken. Try another.';
        return rewind('username', next);
      }
      return fail(next);
    }

    const s = signUp;
    if (s.status === 'complete') await finish();
    else if (s.unverifiedFields.includes('email_address')) await sendCode();
    else fail({ message: 'Your account still needs something we can’t ask for here. Try again in a moment.' });
    setBusy(false);
  };

  const submitCode = async (value: string) => {
    if (value.length < 6) return fail({ message: 'Enter all 6 digits.' });
    setBusy(true);
    const { error } = await signUp.verifications.verifyEmailCode({ code: value });
    if (error) {
      setBusy(false);
      setCode('');
      return fail(explain(error));
    }
    if (signUp.status === 'complete') await finish();
    else fail({ message: 'That worked, but your account still needs something. Try signing in.' });
    setBusy(false);
  };

  const resend = async () => {
    const { error } = await signUp.verifications.sendEmailCode();
    if (error) return fail(explain(error));
    setProblem(null);
    setCode('');
    setNotice('A new code is on its way.');
    startWait();
  };

  const sso = async (strategy: 'oauth_github' | 'oauth_google') => {
    setProvider(strategy);
    const { error } = await signUp.sso({
      strategy,
      redirectUrl: APP_HOME,
      redirectCallbackUrl: '/sign-up/sso-callback',
    });
    if (error) {
      setProvider(null);
      fail(explain(error));
    }
  };

  /* --- where Escape and Back go ------------------------------------------ */

  const at = step === 'done' ? ORDER.length : ORDER.indexOf(step);
  const previous = !connected && at > 0 && at < ORDER.length ? ORDER[at - 1] : null;
  const back = previous && !busy ? () => move(previous) : undefined;

  /* --- the rail ------------------------------------------------------------ */

  const valueOf: Record<Exclude<Step, 'done'>, string> = {
    email: email.trim(),
    username: username.trim(),
    password: '•'.repeat(10),
    code: 'Verified',
  };

  const stops: RailStop[] = connected
    ? [
        { id: 'account', label: 'Account', value: connected, state: 'done' },
        { id: 'username', label: 'Username', value: username.trim(), state: step === 'done' ? 'done' : 'now' },
      ]
    : ORDER.map((s, i): RailStop => ({
        id: s,
        label: STOP[s],
        value: valueOf[s],
        state: i < at ? 'done' : i === at ? 'now' : 'pending',
        onEdit: i < at && step !== 'done' && s !== 'code' && !busy ? () => move(s) : undefined,
      }));

  const progress = connected ? { at: 2, of: 2 } : { at: Math.min(at + 1, ORDER.length), of: ORDER.length };

  /* --- the question on screen --------------------------------------------- */

  const sub: Record<Step, React.ReactNode> = {
    email: 'We’ll send a code to it, so use one you can open now.',
    username: connected ? 'Last thing. You can sign in with it later, too.' : 'You can sign in with it instead of your email.',
    password: `${PASSWORD_MIN} characters or more. A short sentence works well.`,
    code: (
      <>
        We sent a 6-digit code to <strong>{email.trim()}</strong>.
      </>
    ),
    done: 'Opening your space…',
  };

  const clearOnType = (set: (v: string) => void) => (v: string) => {
    set(v);
    if (problem) setProblem(null);
  };

  const onSubmit = (run: () => Promise<unknown>) => (event: React.FormEvent) => {
    event.preventDefault();
    if (!busy) void run();
  };

  const backButton = back && (
    <Minor>
      <MinorButton onClick={back}>Back</MinorButton>
    </Minor>
  );

  let body: React.ReactNode = null;

  if (step === 'email') {
    body = (
      <>
        <form onSubmit={onSubmit(submitEmail)} noValidate>
          <AuthField
            name="email"
            type="email"
            value={email}
            onChange={clearOnType(setEmail)}
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            problem={problem}
            nudge={nudge}
          />
          <Continue busy={busy} busyLabel="One moment…" />
        </form>
        <ProviderRow
          busy={provider}
          options={[
            { id: 'oauth_github', label: 'GitHub', mark: <GitHubMark />, onSelect: () => void sso('oauth_github') },
            { id: 'oauth_google', label: 'Google', mark: <GoogleMark />, onSelect: () => void sso('oauth_google') },
          ]}
        />
      </>
    );
  } else if (step === 'username') {
    body = (
      <form onSubmit={onSubmit(submitUsername)} noValidate>
        <AuthField
          name="username"
          value={username}
          onChange={clearOnType(setUsername)}
          autoComplete="username"
          placeholder="ada_lovelace"
          hint="Letters, numbers, - and _. At least 4 characters."
          problem={problem}
          nudge={nudge}
        />
        <Continue busy={busy} busyLabel="Saving…" label={connected ? 'Finish' : 'Continue'} />
        {backButton}
      </form>
    );
  } else if (step === 'password') {
    body = (
      <form onSubmit={onSubmit(submitPassword)} noValidate>
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
        <AuthField
          name="password"
          value={password}
          onChange={clearOnType(setPassword)}
          autoComplete="new-password"
          reveal
          placeholder="A short sentence works well"
          problem={problem}
          nudge={nudge}
        >
          <LengthMeter length={password.length} min={PASSWORD_MIN} />
        </AuthField>
        <Continue busy={busy} busyLabel="Creating your account…" label="Create account" />
        {backButton}
      </form>
    );
  } else if (step === 'code') {
    body = (
      <form onSubmit={onSubmit(() => submitCode(code))} noValidate>
        <CodeField
          value={code}
          onChange={clearOnType(setCode)}
          onComplete={(value) => {
            if (!busy) void submitCode(value);
          }}
          problem={problem}
          hint={notice}
          nudge={nudge}
        />
        <Continue busy={busy} busyLabel="Checking…" label="Verify" />
        <Minor>
          <MinorButton onClick={() => void resend()} disabled={wait > 0}>
            {wait > 0 ? (
              <span>
                Resend in <span className="tabular-nums">{formatWait(wait)}</span>
              </span>
            ) : (
              'Resend code'
            )}
          </MinorButton>
          <MinorButton onClick={() => move('email')}>Use a different email</MinorButton>
        </Minor>
      </form>
    );
  }

  return (
    <AuthShell
      mode="sign-up"
      stepKey={step}
      question={ASK[step]}
      sub={sub[step]}
      progress={progress}
      rail={{ title: connected ? 'Finishing your account' : 'Creating your account', stops }}
      onBack={back}
      switchHref={looksLikeEmail(email) ? `/sign-in?identifier=${encodeURIComponent(email.trim())}` : '/sign-in'}
      after={<div id="clerk-captcha" className="au-captcha" />}
    >
      {body}
    </AuthShell>
  );
}
