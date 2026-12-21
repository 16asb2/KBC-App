import { verifyFirebaseIdTokenClaims } from './verifyIdToken.ts';
import { getAdminToken, type AdminTokenEnv } from './adminToken.ts';
import { HttpError, loadCaller } from './caller.ts';
import { runCalendarOp, type Gcal } from './calendarOps.ts';

interface Env extends AdminTokenEnv {
  FIREBASE_PROJECT_ID: string;
  GOOGLE_CALENDAR_ID: string;
  SUPER_ADMIN_EMAIL: string;
}

const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // CORS preflight — web/ calls this cross-origin from a browser.
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (url.pathname !== '/calendar' && url.pathname !== '/getAdminCalendarToken') {
      return json({ error: 'Not found' }, 404);
    }
    if (request.method !== 'POST') {
      return json({ error: 'Method not allowed' }, 405);
    }

    // A Firebase ID token is the only credential accepted. It proves who is
    // asking and grants no calendar access of its own.
    //
    // This used to also accept a Google OAuth access token, validated by
    // asking Google's tokeninfo endpoint whether it was live. That was
    // unsound: tokeninfo is public and answers for *any* valid Google token
    // from *any* OAuth client, so anyone could mint one against their own app
    // and trade it here — a confused deputy. Its only caller was mobile/,
    // which never shipped and is gone, so the path was removed.
    const authHeader = request.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return json({ error: 'Missing Authorization header' }, 401);
    }
    const idToken = authHeader.slice(7);
    const claims = await verifyFirebaseIdTokenClaims(idToken, env.FIREBASE_PROJECT_ID);
    if (!claims) {
      return json({ error: 'Invalid or expired credential' }, 401);
    }

    try {
      const admin = await getAdminToken(env);

      // TRANSITIONAL — remove once every open copy of web/ calls /calendar.
      // This hands the admin Calendar token, which can write, to anyone signed
      // in: exactly the hole /calendar exists to close. It is kept only so
      // copies of the app loaded before the switch still show the schedule
      // until they update. See DESIGN.md.
      if (url.pathname === '/getAdminCalendarToken') {
        return json({ access_token: admin.accessToken, expires_in: admin.expiresIn });
      }

      let body: { op?: unknown } & Record<string, unknown>;
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return json({ error: 'Malformed request.' }, 400);
      }
      if (typeof body?.op !== 'string') return json({ error: 'Malformed request.' }, 400);

      const gcal: Gcal = {
        request: (path, init = {}) =>
          fetch(`${CALENDAR_API}/calendars/${encodeURIComponent(env.GOOGLE_CALENDAR_ID)}${path}`, {
            method: init.method ?? 'GET',
            headers: {
              Authorization: `Bearer ${admin.accessToken}`,
              ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            },
            ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
          }),
      };
      const who = () =>
        loadCaller(idToken, claims, {
          projectId: env.FIREBASE_PROJECT_ID,
          superAdminEmail: env.SUPER_ADMIN_EMAIL,
        });
      return json(await runCalendarOp(body.op, body, gcal, who));
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error('Calendar request failed:', e);
      return json({ error: 'Something went wrong talking to Google Calendar. Try again.' }, 502);
    }
  },
};

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() },
  });
}
