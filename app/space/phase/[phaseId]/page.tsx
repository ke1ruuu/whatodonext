import { connection } from 'next/server';
import { getGoalByPhaseIdAction } from '@/app/actions/goals';
import PhaseClient from './PhaseClient';

export default async function PhasePage({ params }: {
  params: Promise<{ phaseId: string }>;
}) {
  await connection();
  const { phaseId } = await params;
  const initialGoal = await getGoalByPhaseIdAction(phaseId);
  return <PhaseClient key={phaseId} phaseId={phaseId} initialGoal={initialGoal} />;
}
