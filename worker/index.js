import { lookup, reissue } from './members.js'
import { login, authorize } from './auth.js'
import { catalog, membershipList, review, roster, saveEvent, saveOffices, submit } from './community.js'
import { Problem, json, numberOf, requireThat } from './common.js'

async function readBody(request, url) {
  requireThat(
    request.headers.get('Origin') === url.origin && request.headers.get('X-TAGS-Request') === '1',
    'Please submit this form from the TAGS website.',
    403,
  )
  requireThat(
    request.headers.get('Content-Type')?.split(';')[0] === 'application/json',
    'Expected JSON.',
    415,
  )
  const reader = request.body?.getReader()
  requireThat(reader, 'Missing form data.')
  const bytes = new Uint8Array(16384)
  let used = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    requireThat(used + value.length <= bytes.length, 'Form is too large.', 413)
    bytes.set(value, used)
    used += value.length
  }
  let body
  try {
    body = JSON.parse(new TextDecoder().decode(bytes.subarray(0, used)))
  } catch {
    throw new Problem(400, 'Invalid form data.')
  }
  requireThat(body && typeof body === 'object' && !Array.isArray(body))
  return body
}

async function api(request, env, url) {
  const db = env.DB
  const path = url.pathname
  const method = request.method
  const route = method + ' ' + path
  if (route === 'GET /api/community') return json(await catalog(db))

  if (method === 'POST' && !path.startsWith('/api/admin/')) {
    const signin = path === '/api/login'
    const limiter = signin ? env.SIGNINS : path === '/api/member-lookup' ? env.LOOKUPS : env.SUBMISSIONS
    const ip = request.headers.get('CF-Connecting-IP') || 'local'
    const { success } = await limiter.limit({ key: ip })
    requireThat(success, 'Too many attempts. Please wait a minute and try again.', 429)
    const body = await readBody(request, url)
    if (signin) return login(request, db, body)
    if (path === '/api/member-lookup') {
      const { contact } = await lookup(db, body.memberId, body.kind, body.memberContact)
      return json(contact)
    }
    const publicForm = /^\/api\/(memberships|volunteers|rsvps|pledges)$/.exec(path)
    if (publicForm) {
      const result = await submit(db, publicForm[1], body)
      return json({ ok: true, ...result }, 202)
    }
  }
  if (path.startsWith('/api/admin/')) {
    const body = method === 'GET' ? null : await readBody(request, url)
    const logout = route === 'POST /api/admin/logout'
    const session = await authorize(request, db, logout)
    if (logout) return session
    if (route === 'GET /api/admin/dashboard') {
      return json({
        ...(await catalog(db, true)),
        memberships: await membershipList(db),
        deadline: session.deadline,
      })
    }
    const rosterPath = /^\/api\/admin\/roster\/(general|\d+)$/.exec(path)
    if (method === 'GET' && rosterPath)
      return json(await roster(db, rosterPath[1] === 'general' ? null : numberOf(rosterPath[1])))
    const replacement = /^\/api\/admin\/memberships\/(\d+)\/reissue$/.exec(path)
    if (method === 'POST' && replacement) return json(await reissue(db, numberOf(replacement[1])))
    const member = /^\/api\/admin\/memberships\/(\d+)$/.exec(path)
    const event = /^\/api\/admin\/events\/(\d+)$/.exec(path)
    if (method === 'PATCH' && member) {
      await review(db, numberOf(member[1]), body.status, session.user_id)
      return json({ ok: true })
    }
    if (route === 'POST /api/admin/events') return json(await saveEvent(db, body), 201)
    if (method === 'PUT' && event) return json(await saveEvent(db, body, numberOf(event[1])))
    if (route === 'PUT /api/admin/offices') {
      await saveOffices(db, body, session.user_id)
      return json({ ok: true })
    }
  }
  throw new Problem(404, 'Unknown endpoint.')
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    try {
      return await api(request, env, url)
    } catch (e) {
      if (e instanceof Problem) return json({ error: e.message }, e.status)
      console.error('TAGS API request failed', request.method, url.pathname, e.name)
      return json({ error: 'Service unavailable. Please try again shortly.' }, 503)
    }
  },
}
