import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { organization } from '../src/content/organization.js'
import { stLouisDate } from '../src/content/events.js'
import { formKind, forms } from '../src/content/forms.js'

test('all four shared URLs render standalone forms without crypto.randomUUID', async (t) => {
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
  const events = [{ id: 7, title: 'Celebration', date: '2099-05-01', groups: [{ id: 1, name: 'Food' }] }]
  assert.deepEqual(Object.values(forms).map((form) => form.path), ['/membership', '/volunteer', '/rsvp', '/contribute'])
  assert.equal(formKind('/'), undefined)
  for (const [kind, { path, title }] of Object.entries(forms)) {
    assert.equal(formKind(path), kind)
    assert.equal(formKind(path + '/'), kind)
    const html = renderToStaticMarkup(createElement(Registration, { kind, organization, events, selected: '7' }))
    assert.ok(html.includes('<h1>' + title + '</h1>'))
    assert.match(html, /<form class="tags-form"/)
    assert.doesNotMatch(html, /<dialog/)
    if (kind === 'memberships') {
      const options = html.match(/<select name="year"[^>]*>(.*?)<\/select>/)[1]
      assert.equal(options, `<option value="${year}" selected="">${year}</option><option value="${year + 1}">${year + 1}</option>`)
      assert.doesNotMatch(html, /name="memberId"/)
      assert.match(html, /value="zelle" selected="">Zelle/)
      assert.match(html, /value="cash">Cash at event/)
      assert.match(html, /name="transactionId"/)
      assert.doesNotMatch(html, /name="cashEvent"/)
    } else {
      assert.match(html, /value="7" selected=""/)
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
  const { DecisionForm, PaymentDetails } = await vite.ssrLoadModule('/src/components/Admin.jsx')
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
