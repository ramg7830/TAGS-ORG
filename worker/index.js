import { deliverMembershipEmails } from './membership-email.js'
import { servePortrait, savePortrait } from './portraits.js'
import { forget, remember, sessionHash } from './autofill.js'
import { lookup, reissue } from './members.js'
import { login, authorize } from './auth.js'
import {
  addTrustee,
  removeTrustee,
  catalog,
  membershipList,
  review,
  roster,
  saveEvent,
  saveOffices,
  submit,
} from './community.js'
import { digest, Problem, json, numberOf, requireThat } from './common.js'

async function readBody(request, url, maxBytes = 16384) {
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
  const bytes = new Uint8Array(maxBytes)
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

function notify(ctx, env, membershipId) {
  if (!env.RESEND_API_KEY) return
  ctx.waitUntil(
    deliverMembershipEmails(env, membershipId).catch(() => {
      console.error('Could not process queued membership emails')
    }),
  )
}

async function api(request, env, url, ctx) {
  const db = env.DB
  const path = url.pathname
  const method = request.method
  const route = method + ' ' + path
  const picture = /^\/api\/trustees\/([a-z0-9-]+)\/photo\/([1-9]\d*)\.jpg$/.exec(path)
  if (method === 'GET' && picture) return servePortrait(db, picture[1], numberOf(picture[2]))
  if (route === 'GET /api/community') return json(await catalog(db))

  if (method === 'POST' && !path.startsWith('/api/admin/')) {
    const signin = path === '/api/login'
    const limiter = signin ? env.SIGNINS : path === '/api/member-lookup' ? env.LOOKUPS : env.SUBMISSIONS
    const ip = request.headers.get('CF-Connecting-IP') || 'local'
    const { success } = await limiter.limit({ key: ip })
    requireThat(success, 'Too many attempts. Please wait a minute and try again.', 429)
    const body = await readBody(request, url)
    if (signin) return login(request, db, body)
    const session = await sessionHash(request)
    if (path === '/api/member-forget') return json({ ok: true }, 200, await forget(db, session))
    if (path === '/api/member-lookup') {
      const { contact, cardHash, usedSession } = await lookup(
        db,
        body.memberId,
        body.kind,
        body.memberContact,
        session,
      )
      return json(contact, 200, usedSession ? undefined : await remember(db, session, cardHash))
    }
    const publicForm = /^\/api\/(memberships|volunteers|rsvps|pledges)$/.exec(path)
    if (publicForm) {
      const { membershipId, ...result } = (await submit(db, publicForm[1], body, session)) ?? {}
      if (membershipId && env.RESEND_API_KEY) {
        notify(ctx, env, membershipId)
        result.emailQueued = true
      }
      let autofillCookie
      if (result?.memberId) {
        // An optional convenience must never turn a committed registration into a failure.
        try {
          autofillCookie = await remember(db, session, await digest(result.memberId.split('.')[1]))
        } catch {
          console.warn('Could not start the registration autofill session')
        }
      }
      return json({ ok: true, ...result }, 202, autofillCookie)
    }
  }
  if (path.startsWith('/api/admin/')) {
    const photo = /^\/api\/admin\/trustees\/([a-z0-9-]+)\/photo$/.exec(path)
    const upload = route === 'POST /api/admin/trustees' || (photo && method === 'PUT')
    const body = method === 'GET' ? null : await readBody(request, url, upload ? 140000 : undefined)
    const logout = route === 'POST /api/admin/logout'
    const session = await authorize(request, db, logout)
    if (logout) return session
    if (route === 'GET /api/admin/dashboard') {
      return json({
        ...(await catalog(db, true)),
        memberships: await membershipList(db),
        emailConfigured: Boolean(env.RESEND_API_KEY),
        deadline: session.deadline,
      })
    }
    const rosterPath = /^\/api\/admin\/roster\/(general|\d+)$/.exec(path)
    if (method === 'GET' && rosterPath)
      return json(await roster(db, rosterPath[1] === 'general' ? null : numberOf(rosterPath[1])))
    const mail = /^\/api\/admin\/memberships\/(\d+)\/emails$/.exec(path)
    if (method === 'POST' && mail) {
      requireThat(env.RESEND_API_KEY, 'Email is paused in this environment.', 503)
      await deliverMembershipEmails(env, numberOf(mail[1]))
      return json({ ok: true })
    }
    const replacement = /^\/api\/admin\/memberships\/(\d+)\/reissue$/.exec(path)
    if (method === 'POST' && replacement) return json(await reissue(db, numberOf(replacement[1])))
    const member = /^\/api\/admin\/memberships\/(\d+)$/.exec(path)
    const event = /^\/api\/admin\/events\/(\d+)$/.exec(path)
    if (method === 'PATCH' && member) {
      const membershipId = numberOf(member[1])
      await review(db, membershipId, body.status, session.user_id)
      if (body.status === 'approved') notify(ctx, env, membershipId)
      return json({ ok: true })
    }
    if (route === 'POST /api/admin/events') return json(await saveEvent(db, body), 201)
    if (method === 'PUT' && event) return json(await saveEvent(db, body, numberOf(event[1])))
    if (photo && (method === 'PUT' || method === 'DELETE')) {
      await savePortrait(db, photo[1], body, session.user_id, method === 'DELETE')
      return json({ ok: true })
    }
    if (route === 'POST /api/admin/trustees') return json(await addTrustee(db, body, session.user_id), 201)
    const trustee = /^\/api\/admin\/trustees\/([a-z0-9-]+)$/.exec(path)
    if (method === 'DELETE' && trustee) {
      await removeTrustee(db, trustee[1], body, session.user_id)
      return json({ ok: true })
    }
    if (route === 'PUT /api/admin/offices') {
      await saveOffices(db, body, session.user_id)
      return json({ ok: true })
    }
  }
  throw new Problem(404, 'Unknown endpoint.')
}

export default {
  async scheduled(_event, env) {
    await deliverMembershipEmails(env)
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    try {
      return await api(request, env, url, ctx)
    } catch (e) {
      if (e instanceof Problem) return json({ error: e.message }, e.status)
      console.error('TAGS API request failed', request.method, url.pathname, e.name)
      return json({ error: 'Service unavailable. Please try again shortly.' }, 503)
    }
  },
}
