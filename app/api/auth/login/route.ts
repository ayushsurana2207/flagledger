import { config } from '@/lib/config';
import { setSession } from '@/lib/auth';

export async function POST(req: Request) {
  const { email, password } = await req.json().catch(() => ({}));
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return Response.json({ error: 'Enter your email and password.' }, { status: 400 });
  }
  const res = await fetch(`${config.apiUrl}/api/v1/auth/login/`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }), cache: 'no-store',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.key) {
    return Response.json({ error: 'That email and password did not match a Flagsmith account.' }, { status: 401 });
  }
  await setSession(body.key);
  return Response.json({ ok: true });
}
