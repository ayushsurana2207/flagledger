import { cookies } from 'next/headers';
import { config } from './config.ts';

export const COOKIE = 'fl_token';

export async function setSession(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: config.secureCookies, path: '/', maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export type Me = { email: string; first_name: string; last_name: string };

// Returns the Flagsmith token and user, or null if the cookie is missing or rejected by Flagsmith.
export async function getSession(): Promise<{ token: string; me: Me } | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const res = await fetch(`${config.apiUrl}/api/v1/auth/users/me/`, {
    headers: { authorization: `Token ${token}` }, cache: 'no-store',
  });
  if (!res.ok) return null;
  return { token, me: await res.json() };
}

export const unauthorized = () => Response.json({ error: 'Sign in first.' }, { status: 401 });
