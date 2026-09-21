import { connection } from 'next/server';
import { cookies } from 'next/headers';
import { getWorkspaceAction } from '@/app/actions/goals';
import WorkspaceClient from './WorkspaceClient';

export default async function WorkspacePage() {
  // Account data belongs to the incoming request and must not be prerendered.
  await connection();
  const preferredGoalId = (await cookies()).get('whatodonext_active_goal_id_v1')?.value;
  const initialData = await getWorkspaceAction(preferredGoalId);
  return <WorkspaceClient initialData={initialData} />;
}
