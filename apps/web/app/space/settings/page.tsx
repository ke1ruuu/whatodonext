import type { Metadata } from 'next';
import SettingsClient from './SettingsClient';

export const metadata: Metadata = {
  title: 'Settings',
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const section = params.section === 'machines' || params.section === 'keyboard' ? params.section : 'connections';
  const githubResult = typeof params.github === 'string' ? params.github : undefined;
  return <SettingsClient section={section} githubResult={githubResult} />;
}
