/**
 * Tests for the calendar operations the Worker runs on members' behalf.
 *
 *   cd worker && npm test
 *
 * These are the checks that used to run only in the browser, where a member
 * holding the Calendar token could skip them. Each runs the real operation
 * against an in-memory stand-in for the Google Calendar events API, so what is
 * asserted is what would have been written to Google.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { runCalendarOp } from '../src/calendarOps.ts';
import { HttpError, callerFromDoc } from '../src/caller.ts';

// ─── A fake Google Calendar ──────────────────────────────────────────────────

function fakeCalendar(seed = []) {
  const events = new Map(seed.map((e) => [e.id, structuredClone(e)]));
  let next = 1;
  const reply = (status, body) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status });

  /** @type {import('../src/calendarOps.ts').Gcal} */
  const gcal = {
    async request(path, init = {}) {
      const method = init.method ?? 'GET';
      const [route, query = ''] = path.split('?');
      const m = route.match(/^\/events\/([^/]+)$/);
      const id = m ? decodeURIComponent(m[1]) : null;

      if (route === '/events' && method === 'GET') {
        const q = new URLSearchParams(query);
        const min = Date.parse(q.get('timeMin'));
        const max = Date.parse(q.get('timeMax'));
        const items = [...events.values()].filter((e) => {
          const s = Date.parse(e.start.dateTime ?? e.start.date);
          const en = Date.parse(e.end.dateTime ?? e.end.date);
          return en > min && s < max;
        });
        return reply(200, { items: structuredClone(items) });
      }
      if (route === '/events' && method === 'POST') {
        const created = { id: `ev${next++}`, ...structuredClone(init.body) };
        events.set(created.id, created);
        return reply(200, structuredClone(created));
      }
      if (id && !events.has(id)) return reply(404, { error: 'notFound' });
      if (id && method === 'GET') return reply(200, structuredClone(events.get(id)));
      if (id && method === 'DELETE') {
        events.delete(id);
        return reply(204);
      }
      if (id && method === 'PATCH') {
        const cur = events.get(id);
        const patch = structuredClone(init.body);
        // Google merges start/end into the stored ones; null clears a field.
        for (const k of ['start', 'end']) {
          if (patch[k]) {
            const merged = { ...cur[k], ...patch[k] };
            for (const f of Object.keys(merged)) if (merged[f] === null) delete merged[f];
            patch[k] = merged;
          }
        }
        events.set(id, { ...cur, ...patch });
        return reply(200, structuredClone(events.get(id)));
      }
      return reply(400, { error: `unhandled ${method} ${path}` });
    },
  };
  return { gcal, events };
}

const member = { uid: 'u-garry', name: 'Garry', isSupervisor: false, isAdmin: false };
const otherMember = { uid: 'u-brooke', name: 'Brooke', isSupervisor: false, isAdmin: false };
const supervisor = { uid: 'u-artur', name: 'Artur', isSupervisor: true, isAdmin: false };

const as = (caller) => async () => caller;
const noCaller = async () => {
  throw new Error('read operations must not look the caller up');
};

const at = (hhmm) => `2027-01-10T${hhmm}:00-05:00`;
const timed = (from, to) => ({ start: { dateTime: at(from) }, end: { dateTime: at(to) } });

function entry(id, kind, owner, from, to, extra = {}) {
  const role = owner.isAdmin ? 'admin' : owner.isSupervisor ? 'supervisor' : 'member';
  return {
    id,
    summary: kind === 'session' ? `${owner.name} (super)` : owner.name,
    ...timed(from, to),
    extendedProperties: {
      private: {
        type: kind,
        createdByUserId: owner.uid,
        createdByRole: role,
        participants: JSON.stringify([{ uid: owner.uid, name: owner.name, role }]),
      },
    },
    ...extra,
  };
}

const special = {
  id: 'sp1',
  summary: 'Ladies Night',
  ...timed('18:00', '21:00'),
  extendedProperties: { private: { type: 'specialEvent', createdByUserId: 'u-artur' } },
};

async function rejects(promise, status, pattern) {
  await assert.rejects(promise, (e) => {
    assert.ok(e instanceof HttpError, `expected HttpError, got ${e}`);
    assert.equal(e.status, status, e.message);
    if (pattern) assert.match(e.message, pattern);
    return true;
  });
}

// ─── Creating ────────────────────────────────────────────────────────────────

test('a member cannot open a supervised session', async () => {
  const { gcal, events } = fakeCalendar();
  await rejects(
    runCalendarOp('createSession', { start: at('17:00'), end: at('19:00') }, gcal, as(member)),
    403,
    /supervisors and admins/,
  );
  assert.equal(events.size, 0);
});

test('a supervisor opens a session under their own name and id', async () => {
  const { gcal } = fakeCalendar();
  const { event } = await runCalendarOp(
    'createSession',
    { start: at('17:00'), end: at('19:00') },
    gcal,
    as(supervisor),
  );
  const p = event.extendedProperties.private;
  assert.equal(event.summary, 'Artur (super)');
  assert.equal(p.type, 'session');
  assert.equal(p.createdByUserId, 'u-artur');
  assert.deepEqual(JSON.parse(p.participants), [{ uid: 'u-artur', name: 'Artur', role: 'supervisor' }]);
});

test('climbing time is always the caller’s own, whatever the request claims', async () => {
  const { gcal } = fakeCalendar();
  const { event } = await runCalendarOp(
    'createClimbing',
    {
      start: at('17:00'),
      end: at('19:00'),
      // None of these are read: identity comes from the sign-in, kind from the operation.
      createdByUserId: 'u-artur',
      type: 'session',
      extendedProperties: { private: { type: 'session' } },
    },
    gcal,
    as(member),
  );
  const p = event.extendedProperties.private;
  assert.equal(p.type, 'climber');
  assert.equal(p.createdByUserId, 'u-garry');
  assert.equal(event.summary, 'Garry');
});

test('a member cannot create a special event', async () => {
  const { gcal } = fakeCalendar();
  await rejects(
    runCalendarOp('createSpecial', { summary: 'Party', start: at('17:00'), end: at('19:00') }, gcal, as(member)),
    403,
  );
});

test('a supervisor creates an all-day special event', async () => {
  const { gcal } = fakeCalendar();
  const { event } = await runCalendarOp(
    'createSpecial',
    { summary: 'Closed', start: '2027-01-10', end: '2027-01-11', allDay: true },
    gcal,
    as(supervisor),
  );
  assert.deepEqual(event.start, { date: '2027-01-10' });
  assert.equal(event.extendedProperties.private.type, 'specialEvent');
});

// ─── Editing and deleting ────────────────────────────────────────────────────

test('a member cannot change or delete someone else’s entries', async () => {
  const { gcal, events } = fakeCalendar([
    entry('b1', 'climber', otherMember, '12:00', '14:00'),
    entry('s1', 'session', supervisor, '12:00', '16:00'),
    special,
  ]);
  for (const id of ['b1', 's1', 'sp1']) {
    await rejects(
      runCalendarOp('update', { id, start: at('12:00'), end: at('13:00'), summary: 'mine now' }, gcal, as(member)),
      403,
    );
    await rejects(runCalendarOp('delete', { id }, gcal, as(member)), 403);
  }
  assert.equal(events.size, 3);
  assert.equal(events.get('b1').summary, 'Brooke');
});

test('a member can change and delete their own climbing time', async () => {
  const { gcal, events } = fakeCalendar([entry('g1', 'climber', member, '12:00', '14:00')]);
  const { event } = await runCalendarOp(
    'update',
    { id: 'g1', start: at('13:00'), end: at('15:00'), summary: 'Garry projecting' },
    gcal,
    as(member),
  );
  assert.equal(event.summary, 'Garry projecting');
  assert.equal(event.start.dateTime, at('13:00'));
  assert.equal(event.extendedProperties.private.customTitle, 'true');
  await runCalendarOp('delete', { id: 'g1' }, gcal, as(member));
  assert.equal(events.size, 0);
});

test('a supervisor can change and delete anything', async () => {
  const { gcal, events } = fakeCalendar([entry('b1', 'climber', otherMember, '12:00', '14:00'), special]);
  await runCalendarOp('update', { id: 'b1', start: at('12:00'), end: at('15:00') }, gcal, as(supervisor));
  assert.equal(events.get('b1').end.dateTime, at('15:00'));
  await runCalendarOp('delete', { id: 'sp1' }, gcal, as(supervisor));
  assert.ok(!events.has('sp1'));
});

test('renaming keeps an entry’s stored kind, so a session stays a session', async () => {
  const { gcal, events } = fakeCalendar([entry('s1', 'session', supervisor, '12:00', '16:00')]);
  await runCalendarOp(
    'update',
    { id: 's1', start: at('12:00'), end: at('16:00'), summary: 'Bouldering with Artur' },
    gcal,
    as(supervisor),
  );
  const p = events.get('s1').extendedProperties.private;
  assert.equal(p.type, 'session');
  assert.equal(p.createdByUserId, 'u-artur');
});

test('deleting an entry that is already gone is not an error', async () => {
  const { gcal } = fakeCalendar();
  assert.deepEqual(await runCalendarOp('delete', { id: 'gone1' }, gcal, as(member)), { ok: true });
});

// ─── Merging ─────────────────────────────────────────────────────────────────

test('touching entries of the same person merge; someone else’s do not', async () => {
  const { gcal, events } = fakeCalendar([
    entry('g1', 'climber', member, '12:00', '13:00'),
    entry('b1', 'climber', otherMember, '13:00', '15:00'),
  ]);
  const written = await runCalendarOp(
    'createClimbing',
    { start: at('13:00'), end: at('16:00') },
    gcal,
    as(member),
  );
  assert.deepEqual(written.removed, ['g1']);
  assert.equal(written.event.start.dateTime, new Date(at('12:00')).toISOString());
  assert.equal(written.event.end.dateTime, new Date(at('16:00')).toISOString());
  assert.ok(!events.has('g1'));
  assert.ok(events.has('b1'));
});

test('a supervisor’s session never merges with their climbing time', async () => {
  const { gcal, events } = fakeCalendar([entry('a1', 'climber', supervisor, '10:00', '12:00')]);
  const written = await runCalendarOp(
    'createSession',
    { start: at('12:00'), end: at('14:00') },
    gcal,
    as(supervisor),
  );
  assert.deepEqual(written.removed, []);
  assert.ok(events.has('a1'));
});

// ─── Leaving a shared roster ─────────────────────────────────────────────────

test('leaving takes only the caller off an old shared roster', async () => {
  const roster = [
    { uid: 'u-artur', name: 'Artur', role: 'supervisor' },
    { uid: 'u-garry', name: 'Garry', role: 'member' },
  ];
  const shared = entry('s1', 'session', supervisor, '12:00', '16:00');
  shared.summary = 'Artur (super) + Garry';
  shared.extendedProperties.private.participants = JSON.stringify(roster);
  const { gcal, events } = fakeCalendar([shared]);

  await runCalendarOp('leave', { id: 's1' }, gcal, as(member));
  const after = events.get('s1');
  assert.equal(after.summary, 'Artur (super)');
  assert.deepEqual(JSON.parse(after.extendedProperties.private.participants), [roster[0]]);
});

// ─── Reading ─────────────────────────────────────────────────────────────────

test('reading needs no member record', async () => {
  const { gcal } = fakeCalendar([special]);
  const { items } = await runCalendarOp(
    'list',
    { timeMin: at('00:00'), timeMax: '2027-01-11T00:00:00-05:00' },
    gcal,
    noCaller,
  );
  assert.deepEqual(items.map((e) => e.id), ['sp1']);
  const { event } = await runCalendarOp('get', { id: 'sp1' }, gcal, noCaller);
  assert.equal(event.summary, 'Ladies Night');
});

// ─── Malformed requests ──────────────────────────────────────────────────────

test('malformed or out-of-bounds requests are refused before reaching Google', async () => {
  const { gcal, events } = fakeCalendar([entry('s1', 'session', supervisor, '12:00', '16:00')]);
  const cases = [
    ['createClimbing', { start: at('19:00'), end: at('17:00') }, /after the start/],
    ['createClimbing', { start: at('17:00'), end: '2027-01-11T17:00:00-05:00' }, /longer than/],
    ['createClimbing', { start: 'tomorrow', end: at('17:00') }, /date and time/],
    ['createClimbing', { start: at('17:00'), end: at('19:00'), summary: 'x'.repeat(201) }, /too long/],
    ['createSession', { start: at('17:00'), end: at('19:00'), summary: 42 }, /must be text/],
    ['update', { id: '../../calendars', start: at('12:00'), end: at('13:00') }, /Malformed entry id/],
    ['update', { id: 's1', start: '2027-01-10', end: '2027-01-11', allDay: true }, /special events/],
    ['createSpecial', { summary: '   ', start: at('17:00'), end: at('19:00') }, /needs a name/],
    ['list', { timeMin: at('00:00'), timeMax: '2029-01-10T00:00:00-05:00' }, /range/],
  ];
  for (const [op, body, pattern] of cases) {
    await rejects(runCalendarOp(op, body, gcal, as(supervisor)), 400, pattern);
  }
  await rejects(runCalendarOp('dropTables', {}, gcal, as(supervisor)), 404);
  assert.equal(events.size, 1);
});

// ─── Who the caller is ───────────────────────────────────────────────────────

const claims = (email, emailVerified = true) => ({ uid: 'u1', email, emailVerified });
const doc = (fields) => ({ fields });

test('roles and name come from the caller’s member record', () => {
  const c = callerFromDoc(
    claims('someone@example.com'),
    doc({
      preferredName: { stringValue: ' Gaz ' },
      name: { stringValue: 'Garry Smith' },
      isSupervisor: { booleanValue: true },
    }),
    'boss@example.com',
  );
  assert.deepEqual(c, { uid: 'u1', name: 'Gaz', isSupervisor: true, isAdmin: false });
  assert.equal(callerFromDoc(claims('x@example.com'), doc({ name: { stringValue: 'Bea' } }), '').name, 'Bea');
});

test('the super-admin is an admin by verified email alone', () => {
  assert.equal(callerFromDoc(claims('boss@example.com'), doc({}), 'Boss@Example.com').isAdmin, true);
  assert.equal(callerFromDoc(claims('boss@example.com', false), doc({}), 'boss@example.com').isAdmin, false);
  assert.equal(callerFromDoc(claims(''), doc({}), '').isAdmin, false);
  assert.equal(
    callerFromDoc(claims('x@example.com'), doc({ isAdmin: { stringValue: 'true' } }), '').isAdmin,
    false,
    'only a real boolean counts',
  );
});
