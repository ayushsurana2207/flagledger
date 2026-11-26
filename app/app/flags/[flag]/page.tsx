import { notFound } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { resolveFlag } from '@/lib/flags';
import { Cockpit } from './Cockpit';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ flag: string }> }) {
  return { title: `FlagLedger · ${(await params).flag}` };
}

export default async function FlagPage({ params }: { params: Promise<{ flag: string }> }) {
  const { flag } = await params;
  const session = (await getSession())!;
  if (!(await resolveFlag(flag, session.token))) notFound();
  return <Cockpit flag={flag} email={session.me.email} resetNeedsToken={!!process.env.DEMO_RESET_TOKEN} />;
}
