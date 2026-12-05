import { redirect } from 'next/navigation';

/* A milestone opens on the roadmap now, in the milestone view, rather than on a
   page of its own. Old links and bookmarks land there. */
export default async function PhasePage({ params }: {
  params: Promise<{ phaseId: string }>;
}) {
  const { phaseId } = await params;
  redirect(`/space?milestone=${encodeURIComponent(phaseId)}`);
}
