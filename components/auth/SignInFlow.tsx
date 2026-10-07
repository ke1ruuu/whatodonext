'use client';

/**
 * Signing in, one question at a time.
 *
 * The first question finds the account (`signIn.create`), so "no such
 * account" is said under the question it answers rather than two screens
 * later. What comes after depends on the account: a password if it has one,
 * otherwise a code by email; then, only if the account asks for it, a second
 * factor or a new-device check. Each of those is its own question, and each
 * one lands on the rail when it is answered.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth, useSignIn } from '@clerk/nextjs';
import { KeyRound } from 'lucide-react';
import { AuthShell, type RailStop } from './AuthShell';
import { AuthField, CodeField, Continue, LengthMeter, Minor, MinorButton } from './fields';
import { GitHubMark, GoogleMark, ProviderRow } from './providers';
import {
  APP_HOME,
  PASSWORD_MIN,
  explain,
  formatWait,
  isCancelled,
  looksLikeEmail,
  useCooldown,
  useEnterApp,
  type Problem,
} from './support';

type Step =
  | 'identifier'
  | 'password'
  | 'email-code'
  | 'reset-code'
  | 'new-password'
  | 'totp'
  | 'backup-code'
  | 'mfa-email'
  | 'mfa-phone'
  | 'trust-email'
  | 'trust-phone'
  | 'done';

type CodeStep = 'email-code' | 'reset-code' | 'totp' | 'mfa-email' | 'mfa-phone' | 'trust-email' | 'trust-phone';

const ASK: Record<Step, string> = {
  identifier: 'What’s your email?',
  password: 'And your password.',
  'email-code': 'Check your inbox.',
  'reset-code': 'Check your inbox.',
  'new-password': 'Choose a new password.',
  totp: 'One more code.',
  'backup-code': 'Use a backup code.',
  'mfa-email': 'One more code.',
  'mfa-phone': 'One more code.',
  'trust-email': 'New device. Quick check.',
  'trust-phone': 'New device. Quick check.',
  done: 'You’re in.',
};

const STOP: Record<Exclude<Step, 'done'>, string> = {
  identifier: 'Account',
  password: 'Password',
  'email-code': 'Email code',
  'reset-code': 'Reset code',
  'new-password': 'New password',
  totp: 'Authenticator code',
  'backup-code': 'Backup code',
  'mfa-email': 'Two-step code',
  'mfa-phone': 'Two-step code',
  'trust-email': 'Device check',
  'trust-phone': 'Device check',
};

const SECRET = '••••••••••';

type SignInResource = ReturnType<typeof useSignIn>['signIn'];

/** The next question Clerk's state calls for, and the code to send with it. */
interface Plan {
  step: Step;
  sentTo?: string;
  send?: () => Promise<{ error: unknown }>;
}

type Factor = { strategy: string; safeIdentifier?: string };

function planSecondFactor(signIn: SignInResource, trust: boolean): Plan | null {
  const factors = (signIn.supportedSecondFactors ?? []) as Factor[];
  const find = (strategy: string) => factors.find((f) => f.strategy === strategy);

  if (!trust && find('totp')) return { step: 'totp' };

  const email = find('email_code');
  const phone = find('phone_code');
  const viaEmail: Plan | null = email
    ? { step: trust ? 'trust-email' : 'mfa-email', sentTo: email.safeIdentifier, send: () => signIn.mfa.sendEmailCode() }
    : null;
  const viaPhone: Plan | null = phone
    ? { step: trust ? 'trust-phone' : 'mfa-phone', sentTo: phone.safeIdentifier, send: () => signIn.mfa.sendPhoneCode() }
    : null;

  // A new-device check is about the inbox you already proved; a second
  // factor prefers the phone, the way Clerk's own ordering does.
  const pick = trust ? viaEmail ?? viaPhone : viaPhone ?? viaEmail;
  if (pick) return pick;
  if (find('backup_code')) return { step: 'backup-code' };
  return null;
}

/** Wherever Clerk says the sign-in stands, the question that answers it. */
function planFor(signIn: SignInResource, identifier: string): Plan | 'complete' | null {
  const first = (signIn.supportedFirstFactors ?? []) as Factor[];
  switch (signIn.status) {
    case 'complete':
      return 'complete';
    case 'needs_second_factor':
      return planSecondFactor(signIn, false);
    case 'needs_client_trust':
      return planSecondFactor(signIn, true);
    case 'needs_new_password':
      return { step: 'new-password' };
    case 'needs_first_factor': {
      if (first.some((f) => f.strategy === 'password')) return { step: 'password' };
      const email = first.find((f) => f.strategy === 'email_code');
      return email
        ? { step: 'email-code', sentTo: email.safeIdentifier || identifier, send: () => signIn.emailCode.sendCode() }
        : null;
    }
    default:
      return null;
  }
}

export function SignInFlow({
  initialIdentifier = '',
  resume = false,
}: {
  initialIdentifier?: string;
  /** Arrived from an SSO callback that still needs a factor. */
  resume?: boolean;
}) {
  const { signIn } = useSignIn();
  const { isLoaded } = useAuth();

  if (!resume) return <Flow initialIdentifier={initialIdentifier} />;

  // Coming back from GitHub or Google: wait until Clerk can say what is still
  // owed, then open on that question.
  if (!isLoaded) {
    return <AuthShell mode="sign-in" stepKey="resume" question="Almost there." sub="Picking up where your provider left off." />;
  }
  const identifier = signIn.identifier ?? '';
  const plan = planFor(signIn, identifier);
  return <Flow initialIdentifier={identifier} resumeAt={plan && plan !== 'complete' ? plan : undefined} />;
}

function Flow({ initialIdentifier, resumeAt }: { initialIdentifier: string; resumeAt?: Plan }) {
  const { signIn } = useSignIn();
  const enterApp = useEnterApp();

  const [step, setStep] = useState<Step>(resumeAt?.step ?? 'identifier');
  const [trail, setTrail] = useState<Step[]>(resumeAt ? ['identifier'] : []);
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState('');
  const [sentTo, setSentTo] = useState(resumeAt?.sentTo ?? '');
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

  /** Ask the next question. `push` records the current one as answered;
   *  without it the new question replaces the current one (another way of
   *  answering the same thing). */
  const move = (next: Step, { push = true }: { push?: boolean } = {}) => {
    setProblem(null);
    setNotice(null);
    setCode('');
    if (push) setTrail((t) => [...t, step]);
    setStep(next);
  };

  const factorFor = (strategy: string) =>
    (signIn.supportedFirstFactors ?? []).find((f) => f.strategy === strategy) as
      | { safeIdentifier?: string }
      | undefined;
  const hasPassword = () => Boolean(factorFor('password'));
  const inboxName = () => factorFor('email_code')?.safeIdentifier || identifier.trim();

  const sendFirstCode = async (push: boolean) => {
    const { error } = await signIn.emailCode.sendCode();
    if (error) return fail(explain(error));
    setSentTo(inboxName());
    startWait();
    move('email-code', { push });
  };

  const finish = async () => {
    setTrail((t) => (step === 'done' ? t : [...t, step]));
    setStep('done');
    setProblem(null);
    const { error } = await signIn.finalize({ navigate: enterApp });
    if (error) {
      setTrail([]);
      setStep('identifier');
      fail(explain(error));
    }
  };

  /** Ask whatever Clerk's state calls for next, sending its code first. */
  const route = async () => {
    const plan = planFor(signIn, identifier.trim());
    if (plan === 'complete') return finish();
    if (!plan) {
      return fail({ message: 'This account needs a step we can’t show here. Try another way to sign in.' });
    }
    if (plan.send) {
      const { error } = await plan.send();
      if (error) return fail(explain(error));
      startWait();
    }
    setSentTo(plan.sentTo ?? '');
    move(plan.step);
  };

  // Resumed on a code question: the code has not been sent yet.
  const sentOnArrival = useRef(false);
  useEffect(() => {
    if (!resumeAt?.send || sentOnArrival.current) return;
    sentOnArrival.current = true;
    void resumeAt.send().then(({ error }) => (error ? fail(explain(error)) : startWait()));
  }, [resumeAt, fail, startWait]);

  const startOver = async () => {
    await signIn.reset();
    setTrail([]);
    setPassword('');
    setNewPassword('');
    setCode('');
    setBackup('');
    setProblem(null);
    setNotice(null);
    setStep('identifier');
  };

  /* --- answers ----------------------------------------------------------- */

  const submitIdentifier = async () => {
    const id = identifier.trim();
    if (!id) return fail({ message: 'Enter your email or username.' });
    setBusy(true);
    const { error } = await signIn.create({ identifier: id });
    if (error) {
      setBusy(false);
      const next = explain(error);
      if (next.code === 'form_identifier_not_found') {
        next.action = {
          label: 'Create an account',
          href: looksLikeEmail(id) ? `/sign-up?email=${encodeURIComponent(id)}` : '/sign-up',
        };
      }
      return fail(next);
    }
    if (hasPassword()) {
      setBusy(false);
      return move('password');
    }
    if (factorFor('email_code')) {
      await sendFirstCode(true);
      return setBusy(false);
    }
    setBusy(false);
    fail({ message: 'This account signs in with GitHub or Google. Use one of the buttons below.' });
  };

  const forgot = async () => {
    setBusy(true);
    const { error } = await signIn.resetPasswordEmailCode.sendCode();
    setBusy(false);
    if (error) return fail(explain(error));
    setSentTo(inboxName());
    startWait();
    move('reset-code', { push: false });
  };

  const submitPassword = async () => {
    if (!password) return fail({ message: 'Enter your password.' });
    setBusy(true);
    const { error } = await signIn.password({ password });
    if (error) {
      setBusy(false);
      setPassword('');
      const next = explain(error);
      if (next.code === 'form_password_incorrect' || next.code === 'form_password_pwned') {
        next.action = { label: 'Reset it', onClick: () => void forgot() };
      }
      return fail(next);
    }
    await route();
    setBusy(false);
  };

  const submitCode = async (value: string) => {
    if (value.length < 6) return fail({ message: 'Enter all 6 digits.' });
    const s = signIn;
    const verify: Record<CodeStep, () => ReturnType<typeof s.emailCode.verifyCode>> = {
      'email-code': () => s.emailCode.verifyCode({ code: value }),
      'reset-code': () => s.resetPasswordEmailCode.verifyCode({ code: value }),
      totp: () => s.mfa.verifyTOTP({ code: value }),
      'mfa-email': () => s.mfa.verifyEmailCode({ code: value }),
      'trust-email': () => s.mfa.verifyEmailCode({ code: value }),
      'mfa-phone': () => s.mfa.verifyPhoneCode({ code: value }),
      'trust-phone': () => s.mfa.verifyPhoneCode({ code: value }),
    };
    setBusy(true);
    const { error } = await verify[step as CodeStep]();
    if (error) {
      setBusy(false);
      setCode('');
      return fail(explain(error));
    }
    await route();
    setBusy(false);
  };

  const submitBackup = async () => {
    const value = backup.trim();
    if (!value) return fail({ message: 'Enter one of your backup codes.' });
    setBusy(true);
    const { error } = await signIn.mfa.verifyBackupCode({ code: value });
    if (error) {
      setBusy(false);
      return fail(explain(error));
    }
    await route();
    setBusy(false);
  };

  const submitNewPassword = async () => {
    if (newPassword.length < PASSWORD_MIN) {
      return fail({ message: `Use at least ${PASSWORD_MIN} characters. You have ${newPassword.length}.` });
    }
    setBusy(true);
    const { error } = await signIn.resetPasswordEmailCode.submitPassword({
      password: newPassword,
      signOutOfOtherSessions: true,
    });
    if (error) {
      setBusy(false);
      return fail(explain(error));
    }
    await route();
    setBusy(false);
  };

  const resend = async () => {
    const s = signIn;
    const send =
      step === 'email-code'
        ? () => s.emailCode.sendCode()
        : step === 'reset-code'
          ? () => s.resetPasswordEmailCode.sendCode()
          : step === 'mfa-phone' || step === 'trust-phone'
            ? () => s.mfa.sendPhoneCode()
            : () => s.mfa.sendEmailCode();
    const { error } = await send();
    if (error) return fail(explain(error));
    setProblem(null);
    setCode('');
    setNotice('A new code is on its way.');
    startWait();
  };

  const sso = async (strategy: 'oauth_github' | 'oauth_google') => {
    setProvider(strategy);
    const { error } = await signIn.sso({
      strategy,
      redirectUrl: APP_HOME,
      redirectCallbackUrl: '/sign-in/sso-callback',
    });
    if (error) {
      setProvider(null);
      fail(explain(error));
    }
  };

  const passkey = async () => {
    setProvider('passkey');
    const { error } = await signIn.passkey({ flow: 'discoverable' });
    if (error) {
      setProvider(null);
      const next = explain(error);
      if (!isCancelled(next)) fail(next);
      return;
    }
    setIdentifier(signIn.identifier ?? '');
    await route();
  };

  /* --- where Escape and Back go ------------------------------------------ */

  const back: (() => void) | undefined =
    busy || provider
      ? undefined
      : step === 'password'
        ? () => void startOver()
        : step === 'email-code'
          ? hasPassword()
            ? () => move('password', { push: false })
            : () => void startOver()
          : step === 'reset-code'
            ? () => move('password', { push: false })
            : step === 'backup-code'
              ? () => move('totp', { push: false })
              : undefined;

  /* --- the rail ------------------------------------------------------------ */

  const valueOf = (s: Step) =>
    s === 'identifier'
      ? identifier.trim() || 'Your account'
      : s === 'password' || s === 'new-password'
        ? SECRET
        : 'Accepted';

  const stops: RailStop[] = [
    ...trail.map((s, i) => ({
      id: `${s}-${i}`,
      label: STOP[s as Exclude<Step, 'done'>],
      value: valueOf(s),
      state: 'done' as const,
      onEdit: s === 'identifier' && step !== 'done' ? () => void startOver() : undefined,
    })),
    ...(step === 'done' ? [] : [{ id: step, label: STOP[step], state: 'now' as const }]),
    ...(step === 'identifier' ? [{ id: 'password-ahead', label: 'Password', state: 'pending' as const }] : []),
  ];

  const progress = { at: step === 'done' ? trail.length : trail.length + 1, of: stops.length };

  /* --- the question on screen --------------------------------------------- */

  const who = <strong>{identifier.trim()}</strong>;
  const inbox = <strong>{sentTo}</strong>;

  const sub: Record<Step, React.ReactNode> = {
    identifier: 'Your username works too.',
    password: (
      <>
        Signing in as {who}.{' '}
        <button type="button" className="au-link" onClick={() => void startOver()}>
          Not you?
        </button>
      </>
    ),
    'email-code': <>We sent a 6-digit code to {inbox}.</>,
    'reset-code': <>To reset your password, enter the 6-digit code we sent to {inbox}.</>,
    'new-password': `${PASSWORD_MIN} characters or more. Saving it signs you out on your other devices.`,
    totp: 'Open your authenticator app and enter the code for What To Do Next.',
    'backup-code': 'One of the codes you saved when you turned on two-step verification. Each one works once.',
    'mfa-email': <>We sent a 6-digit code to {inbox}.</>,
    'mfa-phone': <>We texted a 6-digit code to {inbox}.</>,
    'trust-email': <>You’re signing in from somewhere new, so we sent a 6-digit code to {inbox}.</>,
    'trust-phone': <>You’re signing in from somewhere new, so we texted a 6-digit code to {inbox}.</>,
    done: 'Opening your space…',
  };

  const resendButton = (
    <MinorButton onClick={() => void resend()} disabled={wait > 0}>
      {wait > 0 ? (
        <span>
          Resend in <span className="tabular-nums">{formatWait(wait)}</span>
        </span>
      ) : (
        'Resend code'
      )}
    </MinorButton>
  );

  const startOverButton = <MinorButton onClick={() => void startOver()}>Start over</MinorButton>;
  const backButton = back && <MinorButton onClick={back}>Back</MinorButton>;

  const clearOnType = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    if (problem) setProblem(null);
  };

  const onSubmit = (run: () => Promise<unknown>) => (event: React.FormEvent) => {
    event.preventDefault();
    if (!busy) void run();
  };

  let body: React.ReactNode = null;

  if (step === 'identifier') {
    body = (
      <>
        <form onSubmit={onSubmit(submitIdentifier)} noValidate>
          <AuthField
            name="identifier"
            value={identifier}
            onChange={clearOnType(setIdentifier)}
            autoComplete="username webauthn"
            inputMode="email"
            placeholder="you@example.com"
            problem={problem}
            nudge={nudge}
          />
          <Continue busy={busy} busyLabel="Finding your account…" />
        </form>
        <ProviderRow
          busy={provider}
          options={[
            { id: 'oauth_github', label: 'GitHub', mark: <GitHubMark />, onSelect: () => void sso('oauth_github') },
            { id: 'oauth_google', label: 'Google', mark: <GoogleMark />, onSelect: () => void sso('oauth_google') },
            { id: 'passkey', label: 'Passkey', mark: <KeyRound aria-hidden="true" />, onSelect: () => void passkey() },
          ]}
        />
      </>
    );
  } else if (step === 'password') {
    body = (
      <form onSubmit={onSubmit(submitPassword)} noValidate>
        {/* Password managers match on the account name; give them one. */}
        <input type="text" name="username" autoComplete="username" value={identifier} readOnly hidden />
        <AuthField
          name="password"
          value={password}
          onChange={clearOnType(setPassword)}
          autoComplete="current-password"
          reveal
          placeholder="Password"
          problem={problem}
          nudge={nudge}
        />
        <Continue busy={busy} busyLabel="Signing in…" label="Sign in" />
        <Minor>
          <MinorButton onClick={() => void forgot()}>Forgot password?</MinorButton>
          {factorFor('email_code') && (
            <MinorButton onClick={() => void sendFirstCode(false)}>Email me a code instead</MinorButton>
          )}
        </Minor>
      </form>
    );
  } else if (step === 'new-password') {
    body = (
      <form onSubmit={onSubmit(submitNewPassword)} noValidate>
        <input type="text" name="username" autoComplete="username" value={identifier} readOnly hidden />
        <AuthField
          name="new-password"
          value={newPassword}
          onChange={clearOnType(setNewPassword)}
          autoComplete="new-password"
          reveal
          placeholder="A short sentence works well"
          problem={problem}
          nudge={nudge}
        >
          <LengthMeter length={newPassword.length} min={PASSWORD_MIN} />
        </AuthField>
        <Continue busy={busy} busyLabel="Saving…" label="Save and sign in" />
        <Minor>{startOverButton}</Minor>
      </form>
    );
  } else if (step === 'backup-code') {
    body = (
      <form onSubmit={onSubmit(submitBackup)} noValidate>
        <AuthField
          name="backup-code"
          value={backup}
          onChange={clearOnType(setBackup)}
          autoComplete="one-time-code"
          placeholder="xxxx-xxxx"
          problem={problem}
          nudge={nudge}
        />
        <Continue busy={busy} busyLabel="Checking…" />
        <Minor>
          <MinorButton onClick={() => move('totp', { push: false })}>Use your authenticator app</MinorButton>
          {startOverButton}
        </Minor>
      </form>
    );
  } else if (step !== 'done') {
    const secondFactorStep = step === 'totp' || step.startsWith('mfa-') || step.startsWith('trust-');
    const hasBackup = (signIn.supportedSecondFactors ?? []).some((f) => f.strategy === 'backup_code');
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
          {step !== 'totp' && resendButton}
          {step === 'email-code' && hasPassword() && (
            <MinorButton onClick={() => move('password', { push: false })}>Use your password instead</MinorButton>
          )}
          {step === 'totp' && hasBackup && (
            <MinorButton onClick={() => move('backup-code', { push: false })}>Use a backup code</MinorButton>
          )}
          {secondFactorStep ? startOverButton : backButton}
        </Minor>
      </form>
    );
  }

  return (
    <AuthShell
      mode="sign-in"
      stepKey={step}
      question={ASK[step]}
      sub={sub[step]}
      progress={progress}
      rail={{ title: 'Signing in', stops }}
      onBack={back}
      switchHref={
        looksLikeEmail(identifier) ? `/sign-up?email=${encodeURIComponent(identifier.trim())}` : '/sign-up'
      }
    >
      {body}
    </AuthShell>
  );
}
