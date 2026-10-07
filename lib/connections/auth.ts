import 'server-only';
import { auth } from '@clerk/nextjs/server';
import { ConnectionError } from './store';

export async function requireConnectionUser(): Promise<string> {
  const { userId } = await auth();
  if (!userId) throw new ConnectionError('Sign in to manage connections.', 401);
  return userId;
}
