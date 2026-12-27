import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('all four registration dialogs render without crypto.randomUUID', async (t) => {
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
  for (const [kind, title] of Object.entries({
    volunteers: 'Volunteer with TAGS',
    rsvps: 'Event RSVP',
    pledges: 'Make a contribution',
    memberships: 'Join TAGS',
  })) {
    const html = renderToStaticMarkup(createElement(Registration, { kind, events: [] }))
    assert.ok(html.includes('<h2>' + title + '</h2>'))
  }
})

test('pledges can still get distinct UUIDs when randomUUID is missing', async () => {
  const { pledgeRequestId } = await import('../src/api.js')
  const source = { getRandomValues: crypto.getRandomValues.bind(crypto) }
  const id = pledgeRequestId(source)
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.notEqual(pledgeRequestId(source), id)
})
