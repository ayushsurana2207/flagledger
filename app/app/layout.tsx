import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { config, dashboardLinks, getState } from '@/lib/config';
import { listFlagNames } from '@/lib/flags';
import { FLAG_MODELS } from '@/lib/scenario';
import { getHealthState } from '@/lib/store';
import { Shell } from './Shell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect('/signin');
  const s = getState();
  const flags = await Promise.all((await listFlagNames()).map(async (name) => ({
    name, title: FLAG_MODELS[name]?.title ?? name, health: (await getHealthState(name).catch(() => null))?.status ?? 'unknown',
  })));
  const me = session.me;
  return (
    <Shell
      user={{ email: me.email, name: [me.first_name, me.last_name].filter(Boolean).join(' ') || me.email, initials: `${me.first_name?.[0] ?? ''}${me.last_name?.[0] ?? ''}`.toUpperCase() || 'ME' }}
      flags={flags}
      flagsmith={{ host: config.publicFlagsmithHost, url: dashboardLinks(s).home }}
    >
      {children}
    </Shell>
  );
}
