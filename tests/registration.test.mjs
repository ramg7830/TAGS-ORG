import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { organization } from '../src/content/organization.js'
import { signupFeatures } from '../src/content/permissions.js'
import { stLouisDate } from '../src/content/events.js'
import { formKind, forms } from '../src/content/forms.js'

test('public forms and personal renewal links render without crypto.randomUUID', async (t) => {
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { default: Registration } = await vite.ssrLoadModule('/src/components/Registration.jsx')
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  t.after(() => { delete crypto.randomUUID })
  const year = Number(stLouisDate().slice(0, 4))
  const events = [{ id: 7, title: 'Celebration', date: '2099-05-01', groups: [{ id: 1, name: 'Food' }, { id: 2, name: 'Setup' }] }]
  assert.deepEqual(Object.values(forms).map((form) => form.path), ['/membership', '/renew', '/volunteer', '/rsvp', '/contribute'])
  assert.equal(formKind('/'), undefined)
  for (const [kind, { path, title }] of Object.entries(forms)) {
    assert.equal(formKind(path), kind)
    assert.equal(formKind(path + '/'), kind)
    const html = renderToStaticMarkup(createElement(Registration, {
      kind, organization, events, selected: '7', renewalLink: { year: year + 1, invite: 'personal-link' },
    }))
    assert.ok(html.includes('<h1>' + title + '</h1>'))
    assert.match(html, /<form class="tags-form"/)
    assert.doesNotMatch(html, /<dialog/)
    if (kind === 'renewals') {
      assert.match(html, /name="memberId"/)
      assert.match(html, /Load member details/)
      assert.ok(html.includes(String(year + 1)))
      assert.doesNotMatch(html, /personal-link|name="transactionId"|Submit application/)
      const missing = renderToStaticMarkup(createElement(Registration, { kind, organization, events }))
      assert.match(missing, /request a new link/)
      assert.doesNotMatch(missing, /<form/)
    } else if (kind === 'memberships') {
      const options = html.match(/<select name="year"[^>]*>(.*?)<\/select>/)[1]
      assert.equal(options, `<option value="${year}" selected="">${year}</option><option value="${year + 1}">${year + 1}</option>`)
      assert.doesNotMatch(html, /name="memberId"/)
      assert.match(html, /value="zelle" selected="">Zelle/)
      assert.match(html, /value="cash">Cash at event/)
      assert.match(html, /name="transactionId"/)
      assert.doesNotMatch(html, /name="cashEvent"/)
    } else {
      assert.match(html, /value="7" selected=""/)
      if (kind === 'volunteers') {
        assert.match(html, /<legend>Volunteer groups<\/legend>/)
        assert.equal(html.match(/type="checkbox"[^>]*name="groupIds"/g)?.length, 2)
        assert.match(html, /Choose one or more groups/)
      }
    }
  }
})

test('cash review displays the fee, explicit confirmation and receipt details', async (t) => {
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { DecisionForm, PaymentDetails } = await vite.ssrLoadModule('/src/components/MembershipReview.jsx')
  const member = {
    firstName: 'Anu', lastName: 'Rao', amountDueCents: 5000, status: 'pending',
    paymentMethod: 'cash', cashEvent: 'Bonalu',
  }
  const pending = renderToStaticMarkup(createElement(PaymentDetails, { member }))
  assert.match(pending, /Cash at event/)
  assert.match(pending, /Bonalu/)
  assert.match(pending, /Amount due · \$50/)
  assert.match(pending, /Payment status · Pending/)
  assert.doesNotMatch(pending, /transaction ID|Cash receipt/)
  const decision = renderToStaticMarkup(createElement(DecisionForm, { member, status: 'approved' }))
  assert.match(decision, /Confirm Cash Received &amp; Approve/)
  assert.match(decision, /\$50 in cash for Anu Rao/)
  const paid = renderToStaticMarkup(createElement(PaymentDetails, { member: {
    ...member, status: 'approved', cashStatus: 'settled', cashAmountCents: 5000,
    cashReceipt: 'CASH-2027-1001', receivedBy: 'Test Reviewer', reviewedAt: 1800000000,
  } }))
  assert.match(paid, /Payment status · Paid/)
  assert.match(paid, /CASH-2027-1001/)
  assert.match(paid, /Received by · Test Reviewer/)
  assert.match(paid, /Received on · .*C[DS]T/)
})

test('pledges can still get distinct UUIDs when randomUUID is missing', async () => {
  const { pledgeRequestId } = await import('../src/api.js')
  const source = { getRandomValues: crypto.getRandomValues.bind(crypto) }
  const id = pledgeRequestId(source)
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.notEqual(pledgeRequestId(source), id)
})

test('password screens show the required fields and keep reset tokens out of the markup', async (t) => {
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { default: PasswordForm } = await vite.ssrLoadModule('/src/components/PasswordForm.jsx')
  for (const [mode, fields] of Object.entries({
    login: ['email', 'key'],
    forgot: ['email'],
    setup: ['email', 'key', 'newPassword', 'confirmPassword'],
    change: ['email', 'key', 'newPassword', 'confirmPassword'],
    reset: ['newPassword', 'confirmPassword'],
  })) {
    const entry = { mode, token: 'private-reset-token' }
    const html = renderToStaticMarkup(createElement(PasswordForm, { entry }))
    assert.deepEqual(Array.from(html.matchAll(/name="(\w+)"/g), (m) => m[1]), fields)
    assert(!html.includes(entry.token))
    if (mode === 'login') assert.match(html, /Forgot password\?/)
    if (fields.includes('newPassword')) {
      assert.equal(html.match(/minlength="8"/gi)?.length, 2)
      assert.match(html, /8 characters, including a number and a special character/)
    }
  }
})

test('directory tracks the St. Louis year, approval state and available renewal years per contact', async () => {
  const { directoryRows } = await import('../src/content/directory.js')
  const base = { userId: 1, year: 2026, plan: 'family_annual', memberRef: 'TAGS-2026-AR1000', status: 'approved' }
  const terms = [
    base,
    { ...base, year: 2027, status: 'pending' },
    { ...base, userId: 2, year: 2025 },
    { ...base, userId: 2, year: 2026, status: 'cancelled' },
    { ...base, userId: 3, year: 2027 },
    { ...base, userId: 4, year: 2020, plan: 'life' },
  ]
  const rows = directoryRows(terms, 2026)
  assert.deepEqual(rows.map((row) => row.activity), ['Active', 'Pending', 'Inactive', 'Active', 'Active'])
  assert.equal(rows[1].status, 'pending')
  assert.deepEqual(rows.map((row) => row.displayId),
    [base.memberRef, base.memberRef, base.memberRef, base.memberRef, base.memberRef])
  assert.deepEqual(rows.map((row) => row.renewalYears), [[], [], [2026, 2027], [], []])
  assert.deepEqual(directoryRows([base], 2026)[0].renewalYears, [2027])
  assert.equal(directoryRows([base], 2027)[0].activity, 'Inactive')
  assert.equal(directoryRows([base], 2027)[0].displayId, base.memberRef)
  assert.equal(directoryRows([{ ...base, memberRef: null }], 2027)[0].displayId, '—')
})

test('only the latest approval can be Active, even when the year filter hides it', async () => {
  const { directoryRows, filterMembers } = await import('../src/content/directory.js')
  const original = { id: 1, userId: 5, year: 2025, status: 'approved', plan: 'single_annual', memberRef: 'TAGS-0123456789' }
  const renewal = { ...original, id: 2, year: 2027, linkedMember: 1 }
  const rows = (status, year = 2026) => directoryRows([original, { ...renewal, status }], year)
  assert.deepEqual(rows('pending').map((m) => m.activity), ['Inactive', 'Pending'])
  assert.deepEqual(rows('cancelled').map((m) => m.activity), ['Inactive'])
  assert.deepEqual(rows('approved').map((m) => m.activity), ['Historical', 'Active'])
  assert.deepEqual(rows('approved', 2028).map((m) => m.activity), ['Historical', 'Inactive'])
  const find = (activity) => filterMembers(rows('approved'), { year: '2025', activity, search: 'TAGS-0123456789' }, { key: 'year' })
  assert.deepEqual(find('Historical').map((m) => m.year), [2025])
  assert.deepEqual(find('Active'), [])
  assert.deepEqual(find('Inactive'), [])
  const all = (activity, search = '') => filterMembers(rows('approved'), { year: 'all', activity, search }, { key: 'year' })
  assert.deepEqual(all('Active').map((m) => m.year), [2027])
  assert.deepEqual(all('', 'active').map((m) => m.year), [2027])
  assert.deepEqual(all('', 'historical').map((m) => m.year), [2025])
})

test('Latest shows the complete approved renewal and keeps older application dates in history', async () => {
  const { directoryRows, filterMembers } = await import('../src/content/directory.js')
  const old = { userId: 5, memberRef: 'TAGS-0123456789', id: 2, year: 2025, status: 'approved',
    plan: 'single_annual', submittedAt: 100, reviewedAt: 200, transactionId: 'old-payment' }
  const renewed = { ...old, id: 11, year: 2027, plan: 'family_annual',
    submittedAt: 300, reviewedAt: 400, transactionId: 'renewal-payment', linkedMember: 1 }
  const find = (items, year = '', desc = false) => filterMembers(directoryRows(items, 2026),
    { search: old.memberRef, year }, { key: 'year', desc })
  for (const items of [[old, renewed], [renewed, old]]) {
    const latest = find(items)
    assert.equal(latest.length, 1)
    for (const [key, value] of Object.entries(renewed)) assert.equal(latest[0][key], value)
    assert.equal(latest[0].previousTerm, false)
    assert.deepEqual(find(items, 'all', true).map((m) => m.id), [11, 2])
    const [historical] = find(items, '2025')
    assert.equal(historical.previousTerm, true)
    assert.equal(historical.reviewedAt, old.reviewedAt)
  }
  assert.deepEqual(find([old, { ...renewed, status: 'pending' }]).map((m) => m.id), [2, 11])
  assert.deepEqual(find([old, { ...renewed, status: 'cancelled' }]).map((m) => m.id), [2])
})

test('directory combines search with all filters and sorts each column both ways', async () => {
  const { columns, directoryRows, filterMembers } = await import('../src/content/directory.js')
  const rows = directoryRows([
    { id: 1, userId: 1, status: 'approved', year: 2026, firstName: 'Anu', lastName: 'Rao',
      email: 'anu@example.org', plan: 'family_annual', memberRef: 'TAGS-2026-AR1000' },
    { id: 2, userId: 2, status: 'pending', year: 2027, firstName: 'Priya', lastName: 'Kumar',
      email: 'priya@example.org', plan: 'single_annual' },
  ], 2026)
  assert.equal(rows[1].displayId, 'Pending')
  for (const [key] of columns) {
    const sorted = filterMembers(rows, { search: '' }, { key })
    assert.ok(sorted[0][key] < sorted[1][key])
    assert.deepEqual(filterMembers(rows, { search: '' }, { key, desc: true }), [...sorted].reverse())
  }
  const find = (filters) => filterMembers(rows, filters, { key: 'year' }).map((m) => m.id)
  assert.deepEqual(find({ search: 'RAO anu@', activity: 'Active', plan: 'family_annual', year: '2026' }), [1])
  assert.deepEqual(find({ search: 'active' }), [1])
  assert.deepEqual(find({ search: 'example.org', plan: 'single_annual' }), [2])
  assert.deepEqual(find({ search: 'AR1000', year: '2027' }), [])
  assert.deepEqual(find({ search: 'Rao', activity: 'Inactive' }), [])
})

test('declined terms appear only in approval history without member IDs or decision buttons', async (t) => {
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { default: MemberDirectory } = await vite.ssrLoadModule('/src/components/MemberDirectory.jsx')
  const { MembershipReview } = await vite.ssrLoadModule('/src/components/MembershipReview.jsx')
  const declined = [{
    id: 5, userId: 2, status: 'cancelled', plan: 'family_annual', year: 2027,
    firstName: 'Anu', lastName: 'Rao', memberRef: 'TAGS-2026-AR1000',
    reviewedAt: 1800000000, reviewedBy: 'Lee Helper', declineReason: 'Duplicate application',
  }]
  const directory = renderToStaticMarkup(createElement(MemberDirectory, { items: declined }))
  assert.doesNotMatch(directory, /Download Excel/)
  const adminDirectory = renderToStaticMarkup(createElement(MemberDirectory, { items: declined, admin: true }))
  assert.match(adminDirectory, /disabled=""[^>]*title="Download all matching memberships across all pages"/)
  assert.match(directory, /No memberships yet/)
  assert.doesNotMatch(directory, /Anu|2027|TAGS-2026-AR1000/)
  const review = (items) => renderToStaticMarkup(createElement(MembershipReview, {
    items, declined, write: true, emailConfigured: true,
  }))
  const history = review([])
  assert.match(history, /No applications are waiting for review/)
  assert.match(history, /Declined applications.*<table.*Anu.*Rao.*Family Annual.*2027.*Duplicate application/s)
  assert.match(history, /<td data-label="Declined by">Lee Helper<\/td>/)
  assert.doesNotMatch(history, /Member ID|TAGS-2026-AR1000|>Approve<|>Decline</)
  assert.doesNotMatch(review(null), /Anu|Duplicate application|Declined applications/)
})

test('decision details identify the reviewer and keep provider status on pending applications only', async (t) => {
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { MemberDetails } = await vite.ssrLoadModule('/src/components/MembershipReview.jsx')
  const details = (status, reviewedBy) => renderToStaticMarkup(createElement(MemberDetails, {
    member: { id: 1, status, reviewedBy, familyMembers: [], emails: { receipt: 'accepted' } },
  }))
  for (const [status, label] of [['approved', 'Approved'], ['cancelled', 'Declined']]) {
    const html = details(status, 'Lee Helper')
    assert.ok(html.includes(label + ' by · Lee Helper'))
    assert.doesNotMatch(html, /email provider|Application receipt/)
    assert.ok(details(status, null).includes(label + ' by · Not recorded'))
  }
  assert.match(details('pending', null), /Accepted by email provider/)
  assert.doesNotMatch(details('pending', null), /Approved by|Declined by/)
})

test('Signups keeps RSVPs and volunteers in tabs while pledges have a separate event and general fund picker', async (t) => {
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { default: Signups, SignupTable } = await vite.ssrLoadModule('/src/components/Signups.jsx')
  for (const kind of ['rsvps', 'volunteers', 'pledges']) {
    const rows = [
      { member_id: 'TAGS-2026-AR1000', memberStatus: 'Active', affiliation: 'Member' },
      { member_id: null, affiliation: 'Volunteer' },
      { member_id: 'TAGS-2026-KP1001', memberStatus: 'Inactive', affiliation: 'BOD' },
    ]
    const table = renderToStaticMarkup(createElement(SignupTable, { kind, rows }))
    assert.ok(table.includes('<th scope="col">Member ID</th>'))
    assert.ok(table.includes('TAGS-2026-AR1000<span class="member-status active">Active</span>'))
    assert.ok(table.includes('TAGS-2026-KP1001<span class="member-status inactive">Inactive</span>'))
    assert.ok(table.includes('<td data-label="Member ID" class="signup-member-id">—</td>'))
    if (kind === 'rsvps') {
      assert.doesNotMatch(table, /Affiliation/)
    } else {
      assert.ok(table.includes('<th scope="col">Affiliation</th>'))
      for (const { affiliation } of rows)
        assert.ok(table.includes(`<td data-label="Affiliation">${affiliation}</td>`))
    }
    for (const edit of [null, () => {}]) {
      const empty = renderToStaticMarkup(createElement(SignupTable, { kind, rows: [], edit }))
      const columns = empty.match(/<th scope="col">/g).length
      assert.ok(empty.includes(`colSpan="${columns}"`))
    }
  }
  const view = (tabs, events = []) => renderToStaticMarkup(createElement(Signups, { tabs, events }))
  const events = [{ id: 1, title: 'Festival', date: '2099-01-02' }]
  const signups = view(signupFeatures, events)
  assert.match(signups, /<h2>Signups<\/h2>/)
  assert.equal(signups.match(/role="tab"/g).length, 2)
  assert.match(signups, /id="tab-rsvps" role="tab" aria-selected="true"/)
  assert.match(signups, /id="tab-volunteers" role="tab"/)
  assert.doesNotMatch(signups, /pledges|TAGS general fund/)
  assert.match(view(signupFeatures), /No events available/)
  const pledges = view(['pledges'], events)
  assert.match(pledges, /<h2>Contribution pledges<\/h2>/)
  assert.match(pledges, /aria-label="Pledges for"/)
  assert.match(pledges, /TAGS general fund/)
  assert.match(pledges, /Festival · Jan 2, 2099/)
  assert.doesNotMatch(pledges, /role="tab|RSVPs|Volunteers/)
  assert.match(view(['pledges']), /value="general" selected="">TAGS general fund/)
  const volunteers = view(['volunteers'], events)
  assert.match(volunteers, /Volunteers/)
  assert.match(volunteers, /Festival · Jan 2, 2099/)
  assert.doesNotMatch(volunteers, /RSVPs|Contribution pledges|TAGS general fund/)
})

test('signup suggestions combine renewal years, skip unapproved terms and disambiguate shared contacts', async () => {
  const { signupMembers, memberSuggestions } = await import('../src/content/signupMembers.js')
  const member = { firstName: 'Anu Devi', lastName: 'Rao', email: 'anu@example.org', phone: '3145551212',
    status: 'approved', memberRef: 'TAGS-2026-AR1000' }
  const other = { ...member, firstName: 'Sam', memberRef: 'TAGS-2026-SR1001', year: 2026 }
  const cards = signupMembers([
    { ...member, year: 2026 }, { ...member, year: 2027 }, other,
    { ...member, status: 'pending', memberRef: 'pending' },
    { ...member, status: 'cancelled', memberRef: 'declined' },
  ], 2027)
  assert.deepEqual(cards.map((card) => card.memberStatus), ['Active', 'Inactive'])
  assert.equal(cards.length, 2)
  assert.equal(memberSuggestions(cards, { firstName: 'Anu  Devi', lastName: 'rao' }).choices.length, 1)
  for (const partial of [{ email: 'ANU@example.org' }, { phone: '+1 (314) 555-1212' }]) {
    const match = memberSuggestions(cards, partial)
    assert.equal(match.choices.length, 2)
    assert.equal(match.linked, undefined)
  }
  assert.equal(memberSuggestions(cards, { ...member, phone: '+1 (314) 555-1212' }).linked.memberRef, member.memberRef)
  assert.equal(memberSuggestions(cards, { ...member, email: 'changed@example.org' }, member.memberRef).linked, undefined)
  const duplicates = signupMembers([member, { ...member, memberRef: 'TAGS-2026-AR1002' }])
  assert.equal(memberSuggestions(duplicates, member).ambiguous, true)
  assert.equal(memberSuggestions(duplicates, member, member.memberRef).linked.memberRef, member.memberRef)
})

test('only the Super-Admin sees trustee removal controls even with full delegated permissions', async (t) => {
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { default: Trustees } = await vite.ssrLoadModule('/src/components/Trustees.jsx')
  const trustees = [{ id: 'one', name: 'Example Trustee', photo: '/photo.jpg' }, { id: 'two', name: 'Another Trustee' }]
  const permissions = { trustees: ['READ', 'WRITE', 'DELETE'], committee: ['READ', 'WRITE', 'DELETE'] }
  const view = (isAdmin, isSuperAdmin) => renderToStaticMarkup(createElement(Trustees, {
    data: { isAdmin, isSuperAdmin, trustees, committee: [{ id: 'one', role: 'President' }], permissions },
  }))
  for (const html of [view(false, false), view(true, false)]) {
    assert.doesNotMatch(html, /remove-trustee|Confirm removal/)
    assert.match(html, /Edit photo for Example Trustee/)
    assert.match(html, /Add trustee/)
  }
  assert.equal(view(true, true).match(/class="remove-trustee"/g)?.length, 2)
})
