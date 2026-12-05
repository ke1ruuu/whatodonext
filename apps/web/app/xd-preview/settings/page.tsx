import { notFound } from 'next/navigation';
import SettingsClient from '@/app/space/settings/SettingsClient';

// Temporary development-only visual harness. Requests use synthetic browser
// fixtures; no signed-in user's data is exposed here.
export default async function Preview({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const query = await searchParams;
  return <SettingsClient section={query.section === 'machines' || query.section === 'keyboard' ? query.section : 'connections'} />;
}
