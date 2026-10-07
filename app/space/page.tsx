import { connection } from 'next/server';
import { cookies } from 'next/headers';
import { getGoalIdByPhaseIdAction, getWorkspaceAction } from '@/app/actions/goals';
import WorkspaceClient from './WorkspaceClient';

export default async function WorkspacePage({ searchParams }: {
  searchParams: Promise<{ milestone?: string | string[] }>;
}) {
  // Account data belongs to the incoming request and must not be prerendered.
  await connection();
  const { milestone } = await searchParams;
  /* Opened on a milestone: its goal is the one to load, whatever was last
     looked at here. A milestone that is not this person's falls back to the
     usual roadmap rather than to an error. */
  const milestoneGoalId =
    typeof milestone === 'string' ? await getGoalIdByPhaseIdAction(milestone) : null;
  const preferredGoalId =
    milestoneGoalId ?? (await cookies()).get('whatodonext_active_goal_id_v1')?.value;
  const initialData = await getWorkspaceAction(preferredGoalId);
  return <WorkspaceClient initialData={initialData} openedOnMilestone={Boolean(milestoneGoalId)} />;
}
