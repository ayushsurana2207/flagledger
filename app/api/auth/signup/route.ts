import { config } from '@/lib/config';
import { setSession } from '@/lib/auth';

export async function POST(req: Request) {
  const { email, password, first_name, last_name } = await req.json().catch(() => ({}));
  if (![email, password, first_name, last_name].every((v) => typeof v === 'string' && v.trim())) {
    return Response.json({ error: 'Fill in every field.' }, { status: 400 });
  }
  const res = await fetch(`${config.apiUrl}/api/v1/auth/users/`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
    body: JSON.stringify({ email, password, re_password: password, first_name, last_name }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.key) {
    // Flagsmith returns field errors like {"password": ["This password is too short..."]}.
    const first = Object.values(body ?? {}).flat().find((v) => typeof v === 'string');
    const error = res.status === 403 ? 'Sign-up is turned off on this Flagsmith. Ask an admin for an invite.' : (first as string) ?? 'Flagsmith could not create the account.';
    return Response.json({ error }, { status: res.status === 403 ? 403 : 400 });
  }
  await setSession(body.key);
  return Response.json({ ok: true });
}
