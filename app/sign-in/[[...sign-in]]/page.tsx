import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { SignInFlow } from '@/components/auth/SignInFlow';
import { SSOCallback } from '@/components/auth/SSOCallback';
import { APP_HOME } from '@/components/auth/constants';

export const metadata: Metadata = {
  title: 'Sign in — What To Do Next',
};

/* One route, three doors: the flow itself, `/sso-callback` for GitHub and
   Google to return to, and `/continue` for a sign-in the callback handed back
   still needing a factor. */
export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ 'sign-in'?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ 'sign-in': segments }, query] = await Promise.all([params, searchParams]);
  const at = segments?.[0];

  if (at === 'sso-callback') return <SSOCallback mode="sign-in" />;

  const { userId } = await auth();
  if (userId) redirect(APP_HOME);

  const identifier = typeof query.identifier === 'string' ? query.identifier : '';
  return <SignInFlow initialIdentifier={identifier} resume={at === 'continue'} />;
}
