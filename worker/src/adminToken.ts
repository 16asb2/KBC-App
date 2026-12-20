/**
 * A short-lived Google access token for the KBC admin account, from the
 * refresh token stored as a Worker secret.
 *
 * Kept per isolate until a minute before it expires, so a burst of calendar
 * requests costs one exchange with Google rather than one each.
 */

export interface AdminTokenEnv {
  GOOGLE_ADMIN_CLIENT_ID: string;
  GOOGLE_ADMIN_CLIENT_SECRET: string;
  GOOGLE_ADMIN_REFRESH_TOKEN: string;
}

export type AdminToken = { accessToken: string; expiresIn: number };

let cached: { token: string; expiresAt: number } | null = null;

export async function getAdminToken(env: AdminTokenEnv): Promise<AdminToken> {
  const now = Date.now();
  if (cached && now < cached.expiresAt) {
    return { accessToken: cached.token, expiresIn: Math.floor((cached.expiresAt - now) / 1000) };
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_ADMIN_CLIENT_ID,
      client_secret: env.GOOGLE_ADMIN_CLIENT_SECRET,
      refresh_token: env.GOOGLE_ADMIN_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }).toString(),
  });
  if (!res.ok) {
    console.error('Admin token refresh failed:', res.status, await res.text());
    throw new Error('Token refresh failed');
  }
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  const expiresIn = data.expires_in ?? 3600;
  cached = { token: data.access_token, expiresAt: now + (expiresIn - 60) * 1000 };
  return { accessToken: data.access_token, expiresIn };
}
