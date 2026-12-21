import { describe, expect, it, vi } from 'vitest'
import adminHtml from '../../../admin-web/index.html?raw'

// The admin panel shows text that members wrote, to people who can read and
// change everything. A name of `<img onerror=…>` that reaches innerHTML as it
// stands runs as the admin reading it.
//
// `admin-web/` is one static file with no test run of its own, so, as in the
// *.adminMirror tests, this lifts its script out and runs it — here against a
// stand-in page that records the HTML each screen produces, with hostile text
// in every field.

const HOSTILE = `"'><img src=x onerror=boom()>`

type FakeElement = Record<string, unknown> & { innerHTML: string; value: string; checked: boolean }

function fakeElement(): FakeElement {
  return {
    innerHTML: '',
    textContent: '',
    value: '',
    href: '',
    checked: false,
    disabled: false,
    style: {},
    dataset: {},
    options: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {},
    appendChild() {},
  }
}

function loadPanel() {
  const match = adminHtml.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/)
  if (!match) throw new Error('could not find an inline script in admin-web/index.html')
  const elements = new Map<string, FakeElement>()
  const el = (id: string) => {
    if (!elements.has(id)) elements.set(id, fakeElement())
    return elements.get(id)!
  }
  const updates: Record<string, unknown>[] = []
  const collection = () => ({
    doc: () => ({
      set: async () => {},
      update: async (u: Record<string, unknown>) => void updates.push(u),
    }),
    add: async () => ({ id: 'new' }),
    get: async () => ({ docs: [] }),
  })
  const auth = { currentUser: null, onAuthStateChanged() {} }
  const confirm = vi.fn(() => false)
  const deferred: (() => void)[] = []
  const run = new Function(
    'document',
    'window',
    'firebase',
    'localStorage',
    'setTimeout',
    'confirm',
    `${match[1]}\n;return (code) => eval(code)`,
  )(
    {
      getElementById: el,
      querySelectorAll: () => [],
      createElement: fakeElement,
      body: fakeElement(),
    },
    { addEventListener() {} },
    { initializeApp() {}, auth: () => auth, firestore: () => ({ collection }) },
    { getItem: () => null, setItem() {} },
    (fn: () => void) => void deferred.push(fn),
    confirm,
  ) as (code: string) => unknown
  run(`currentUser={uid:'admin',email:'admin@example.com',isAdmin:true}`)
  /** Put data into one of the panel's own variables. */
  const set = (name: string, value: unknown) => run(`${name}=${JSON.stringify(value)}`)
  // What the panel put off with setTimeout while starting up is dropped (it
  // polls for Google's Drive script); what a test causes can be run with this.
  deferred.length = 0
  const runDeferred = () => deferred.splice(0).forEach((fn) => fn())
  return { el, run, set, confirm, updates, runDeferred }
}

/** Every hostile field reached the page, `times` of them, and none as markup. */
function expectInert(html: string, times: number) {
  expect(html).not.toContain('<img')
  expect(html.split('&lt;img').length - 1).toBeGreaterThanOrEqual(times)
}

describe('the admin panel never renders stored text as HTML', () => {
  const log = {
    id: 'l1',
    timestamp: '2026-12-21T10:00:00.000Z',
    userName: HOSTILE,
    accessType: HOSTILE,
    notes: HOSTILE,
    amendedBy: HOSTILE,
    amendedAt: '2026-12-21T10:00:00.000Z',
  }

  it('sign-in book', () => {
    const p = loadPanel()
    p.set('logEntries', [log])
    p.run('renderLogTable()')
    expectInert(p.el('log-table').innerHTML, 4)
  })

  it('purchases, and the purchase form', () => {
    const p = loadPanel()
    p.set('receiptList', [log])
    p.run('renderReceiptsTable()')
    expectInert(p.el('rec-table').innerHTML, 3)
    p.run('openPurchaseModal(0)')
    expectInert(p.el('pur-edit-access').innerHTML, 1)
  })

  it('members, and the member form', () => {
    const p = loadPanel()
    const contact = JSON.stringify({ name: HOSTILE, relationship: HOSTILE, phone: HOSTILE })
    p.set('memberList', [
      {
        uid: 'm1',
        name: HOSTILE,
        legalName: HOSTILE,
        preferredName: `${HOSTILE}2`,
        email: HOSTILE,
        phone: HOSTILE,
        emergencyContact: contact,
        membershipAccessPass: HOSTILE,
        membershipConfirmed: false,
        membershipStart: HOSTILE,
        membershipExpiry: HOSTILE,
        punchPassRemaining: HOSTILE,
        memberSince: HOSTILE,
        lastSignInAt: HOSTILE,
        lastUpdatedBy: HOSTILE,
        lastUpdatedAt: HOSTILE,
        claimedRoles: JSON.stringify({ isAdmin: HOSTILE }),
        waiverLiability: JSON.stringify({
          signedAt: HOSTILE,
          signedBy: HOSTILE,
          guardian: HOSTILE,
        }),
      },
    ])
    p.el('mem-include-inactive').checked = true
    p.run('renderMembersTable()')
    expectInert(p.el('mem-table').innerHTML, 8)
    p.run('openEditModal(0)')
    expectInert(p.el('edit-waiver-note').innerHTML, 1)
  })

  it('climbs and seasons', () => {
    const p = loadPanel()
    p.set('boulderList', [
      {
        id: 'b1',
        number: HOSTILE,
        name: HOSTILE,
        setter: HOSTILE,
        tapeColor: HOSTILE,
        locations: [HOSTILE],
        ascentCount: HOSTILE,
        gradeVotes: { a: HOSTILE },
      },
    ])
    p.run('renderBouldersTable()')
    expectInert(p.el('climbs-table').innerHTML, 6)
    p.set('seasonList', [{ id: 's1', name: HOSTILE }])
    p.run('renderSeasonsList()')
    expectInert(p.el('seasons-list').innerHTML, 1)
  })

  it('activity', () => {
    const p = loadPanel()
    const row = { at: '', name: HOSTILE, email: HOSTILE, source: HOSTILE, action: HOSTILE }
    p.set('activityRows', [{ ...row, target: HOSTILE, detail: HOSTILE }])
    p.el('act-source').value = 'all'
    p.run('renderActivity()')
    expectInert(p.el('act-table').innerHTML, 5)
  })

  it('import previews', () => {
    const p = loadPanel()
    const csv = `"${HOSTILE.replaceAll('"', '""')}"`
    p.el('import-text').value = `Legal Name,Email\n${csv},${csv}`
    p.run('previewImport()')
    expectInert(p.el('import-preview').innerHTML, 2)
    p.el('pur-import-text').value = `Member,Date,Purchase\n${csv},2026-01-01,Annual`
    p.run('previewPurchaseImport()')
    expectInert(p.el('pur-import-preview').innerHTML, 1)
  })
})

describe('the admin panel does not follow links it should not', () => {
  function openWith(url: string) {
    const p = loadPanel()
    p.set('memberView', [
      { uid: 'm1', waiverPdfUrl: url, waiverLiability: JSON.stringify({ docUrl: url }) },
    ])
    p.run('openEditModal(0)')
    return { note: p.el('edit-waiver-note').innerHTML, pdf: p.el('edit-waiver-pdf-link').href }
  }

  it('drops a link that would run code', () => {
    for (const url of [
      'javascript:boom()',
      ' JavaScript:boom()',
      'data:text/html,<b>',
      'http://x.ca',
    ]) {
      const { note, pdf } = openWith(url)
      expect(note).not.toContain('<a')
      expect(pdf).toBe('#')
    }
  })

  it('keeps a real one', () => {
    const { note, pdf } = openWith('https://docs.google.com/document/d/1/edit')
    expect(note).toContain('href="https://docs.google.com/document/d/1/edit"')
    expect(pdf).toBe('https://docs.google.com/document/d/1/edit')
  })
})

describe('roles are granted only on purpose', () => {
  // `claimedRoles` is on the member's own document, where they can write it.
  const member = {
    uid: 'm1',
    legalName: 'Mal Ory',
    claimedRoles: JSON.stringify({ isAdmin: true, isSupervisor: true }),
  }

  it('does not tick the role boxes on the member’s own say-so', () => {
    const p = loadPanel()
    p.set('memberView', [member])
    p.run('openEditModal(0)')
    p.runDeferred()
    expect(p.el('edit-adm').checked).toBe(false)
    expect(p.el('edit-sup').checked).toBe(false)
    expect(p.el('edit-role-note').textContent).toContain('an admin and a supervisor')
  })

  it('asks before making someone an admin, and does nothing if refused', async () => {
    const p = loadPanel()
    p.set('memberView', [member])
    p.run('openEditModal(0)')
    p.el('edit-adm').checked = true
    await p.run('saveEdit()')
    expect(p.confirm).toHaveBeenCalledWith('Make Mal Ory an admin?')
    expect(p.updates).toEqual([])
  })
})

describe('CSV export', () => {
  it('marks text that a spreadsheet would run as a formula, and leaves numbers alone', () => {
    const p = loadPanel()
    const cell = (v: unknown) => p.run(`csvCell(${JSON.stringify(v)})`)
    expect(cell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`)
    expect(cell('@SUM(A1)')).toBe(`"'@SUM(A1)"`)
    expect(cell('+cmd|calc')).toBe(`"'+cmd|calc"`)
    expect(cell('+1 (613) 555-0100')).toBe('"+1 (613) 555-0100"')
    expect(cell(-5)).toBe('"-5"')
    expect(cell('Jane')).toBe('"Jane"')
  })
})
