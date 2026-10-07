import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { SignUpFlow } from '@/components/auth/SignUpFlow';
import { SSOCallback } from '@/components/auth/SSOCallback';
import { APP_HOME } from '@/components/auth/constants';

export const metadata: Metadata = {
  title: 'Create an account — What To Do Next',
};

/* One route, three doors: the flow itself, `/sso-callback` for GitHub and
   Google to return to, and `/continue` for an account started with one of
   them that still needs a username. */
export default async function SignUpPage({
  params,
  searchParams,
}: {
  params: Promise<{ 'sign-up'?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ 'sign-up': segments }, query] = await Promise.all([params, searchParams]);
  const at = segments?.[0];

  if (at === 'sso-callback') return <SSOCallback mode="sign-up" />;

  const { userId } = await auth();
  if (userId) redirect(APP_HOME);

  const email = typeof query.email === 'string' ? query.email : '';
  return <SignUpFlow initialEmail={email} resume={at === 'continue'} />;
}
