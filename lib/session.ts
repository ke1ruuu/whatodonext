import 'server-only';
import { auth } from '@clerk/nextjs/server';

/**
 * The signed-in person's id, or a refusal.
 *
 * Every server action that spends a model call or touches someone's plan
 * starts here. There used to be a shared `guest` account behind a missing
 * session, which on a public URL meant anyone could read and write it and
 * run the agents on this deployment's API key. Nobody signed in now gets
 * nothing.
 */
export async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) throw new Error('Sign in to do that.');
  return userId;
}
