import { publicRenewal } from './renewals.js'
import { saveSignup } from './signups.js'
import { removeRecord } from './removal.js'
import { deliverMembershipEmails, sendRenewalReminder } from './membership-email.js'
import { servePortrait, savePortrait } from './portraits.js'
import { forget, remember, sessionHash } from './autofill.js'
import { lookup, reissue, renew } from './members.js'
import { issueChallenge } from './login-challenge.js'
import { sendReset, updatePassword } from './passwords.js'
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
import {
  accessFor,
  createAccount,
  listAccounts,
  changeAccount,
  setAdminRole,
  deleteAccount,
  replaceKey,
  linkPortrait,
  enforce,
} from './access.js'
import { allowed, rosterFeatures } from '../src/content/permissions.js'
import { emailOf, Problem, json, numberOf, requireThat } from './common.js'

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

  const changePassword = route === 'POST /api/admin/password'
  if (method === 'POST' && (!path.startsWith('/api/admin/') || changePassword)) {
    const challenge = path === '/api/login/challenge'
    const signin = path === '/api/login' || challenge
    const password = changePassword || path.startsWith('/api/password/')
    const lookupRequest = path === '/api/member-lookup' || path === '/api/renewals/lookup'
    const limiter = signin || password ? env.SIGNINS : lookupRequest ? env.LOOKUPS : env.SUBMISSIONS
    const ip = request.headers.get('CF-Connecting-IP') || 'local'
    const { success } = await limiter.limit({ key: challenge ? 'challenge:' + ip : ip })
    requireThat(success, 'Too many attempts. Please wait a minute and try again.', 429)
    const body = await readBody(request, url)
    if (challenge) return issueChallenge(env)
    if (signin) return login(request, env, body)
    if (path === '/api/password/forgot') {
      requireThat(env.RESEND_API_KEY, 'Password reset email is unavailable. Contact TAGS.', 503)
      const email = emailOf(body.email)
      ctx.waitUntil(sendReset(env, email).catch(() => console.error('Password reset email failed')))
      return json({ ok: true }, 202)
    }
    if (changePassword || path === '/api/password/setup' || path === '/api/password/reset') {
      const current = changePassword ? await authorize(request, db, false) : null
      return updatePassword(request, env, body, path.slice('/api/'.length), current)
    }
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
    if (path === '/api/renewals/lookup') return json(await publicRenewal(env, body, true))
    const publicForm = /^\/api\/(memberships|renewals|volunteers|rsvps|pledges)$/.exec(path)
    if (publicForm) {
      const { membershipId, ...result } = (publicForm[1] === 'renewals'
        ? await publicRenewal(env, body, false)
        : await submit(db, publicForm[1], body, session)) ?? {}
      if (membershipId && env.RESEND_API_KEY) {
        notify(ctx, env, membershipId)
        result.emailQueued = true
      }
      return json({ ok: true, ...result }, 202)
    }
  }
  if (path.startsWith('/api/admin/')) {
    const photo = /^\/api\/admin\/trustees\/([a-z0-9-]+)\/photo$/.exec(path)
    const upload = route === 'POST /api/admin/trustees' || (photo && method === 'PUT')
    const body = method === 'GET' ? null : await readBody(request, url, upload ? 140000 : undefined)
    const logout = route === 'POST /api/admin/logout'
    const session = await authorize(request, db, logout)
    if (logout) return session
    const access = await accessFor(db, session.user_id)
    const can = (feature, action) => allowed(access.permissions, feature, action)
    const check = (feature, action) => enforce(access, feature, action)
    const rosterKeys = rosterFeatures.filter((key) => can(key))
    const canAssign = can('committee', 'WRITE')
    const canVacate = can('committee', 'DELETE')
    const account = /^\/api\/admin\/access\/(\d+)(\/key|\/photo|\/role)?$/.exec(path)
    if (path === '/api/admin/access' || account) {
      requireThat(access.isAdmin, 'Only administrators manage user access.', 403)
      const { isSuperAdmin } = access
      if (account && (account[2] === '/role' || method === 'DELETE')) {
        requireThat(isSuperAdmin, 'Only a Super-Admin can manage Admin roles or delete users.', 403)
        if (account[2] === '/role' && method === 'PUT')
          return json(await setAdminRole(db, numberOf(account[1]), body))
        if (!account[2] && method === 'DELETE')
          return json(await deleteAccount(db, numberOf(account[1]), body))
      }
      if (!account && method === 'GET') return json(await listAccounts(db, isSuperAdmin))
      if (!account && method === 'POST')
        return json(await createAccount(env, body, session.user_id, isSuperAdmin), 201)
      if (account?.[2] === '/photo' && method === 'PUT')
        return json(await linkPortrait(db, numberOf(account[1]), body))
      if (account?.[2] === '/key' && method === 'POST')
        return json(await replaceKey(env, numberOf(account[1]), body, session.user_id))
      if (account && !account[2] && method === 'PUT')
        return json(await changeAccount(db, numberOf(account[1]), body, session.user_id, isSuperAdmin))
      throw new Problem(404, 'Unknown endpoint.')
    }
    if (route === 'GET /api/admin/dashboard') {
      const result = { ...access, deadline: session.deadline }
      if (can('members')) {
        result.memberships = await membershipList(db)
        result.emailConfigured = Boolean(env.RESEND_API_KEY)
        if (access.isAdmin) result.localPreview = env.LOCAL_LOGIN === '1'
      }
      const showTrustees = can('trustees') || can('trustees', 'DELETE')
      const showCommittee = can('committee') || canAssign || canVacate
      if (can('events') || rosterKeys.length || showTrustees || showCommittee) {
        const { events, trustees, committee, revision } = await catalog(db, true, access.isSuperAdmin)
        if (can('events')) result.events = events
        else if (rosterKeys.length)
          result.signupEvents = events
            .filter((e) => e.published)
            .map(({ id, title, date }) => ({ id, title, date }))
        // Offices and names are public. Editing metadata is limited to the corresponding tools.
        if (showTrustees) result.trustees = trustees
        else if (canAssign) result.officeChoices = trustees.map(({ id, name }) => ({ id, name }))
        if (showCommittee) result.committee = committee
        else if (showTrustees) result.publicOffices = committee
        if (canAssign || canVacate || can('trustees', 'DELETE')) result.revision = revision
      }
      return json(result)
    }
    const rosterPath = /^\/api\/admin\/roster\/(general|\d+)$/.exec(path)
    if (method === 'GET' && rosterPath) {
      requireThat(
        rosterKeys.length && (rosterPath[1] !== 'general' || can('pledges')),
        'Signups unavailable.',
        403,
      )
      return json(await roster(db, rosterPath[1] === 'general' ? null : numberOf(rosterPath[1]), rosterKeys, access.isAdmin))
    }
    const mail = /^\/api\/admin\/memberships\/(\d+)\/emails$/.exec(path)
    if (method === 'POST' && mail) {
      check('members', 'WRITE')
      requireThat(env.RESEND_API_KEY, 'Email is paused in this environment.', 503)
      await deliverMembershipEmails(env, numberOf(mail[1]))
      return json({ ok: true })
    }
    const reminder = /^\/api\/admin\/memberships\/(\d+)\/reminder$/.exec(path)
    if (method === 'POST' && reminder) {
      requireThat(access.isAdmin, 'Only administrators can send renewal reminders.', 403)
      return json(await sendRenewalReminder(env, numberOf(reminder[1]), body))
    }
    const renewal = /^\/api\/admin\/memberships\/(\d+)\/renew$/.exec(path)
    if (method === 'POST' && renewal) {
      check('members', 'READ')
      check('members', 'WRITE')
      const result = await renew(db, numberOf(renewal[1]), body)
      notify(ctx, env, result.membershipId)
      return json(result, 202)
    }
    const replacement = /^\/api\/admin\/memberships\/(\d+)\/reissue$/.exec(path)
    if (method === 'POST' && replacement) {
      check('members', 'READ')
      check('members', 'WRITE')
      return json(await reissue(db, numberOf(replacement[1])))
    }
    const member = /^\/api\/admin\/memberships\/(\d+)$/.exec(path)
    const event = /^\/api\/admin\/events\/(\d+)$/.exec(path)
    const signup = /^\/api\/admin\/signups\/(rsvps|volunteers|pledges)(?:\/([a-f0-9]{32}))?$/.exec(path)
    if (signup && ((method === 'POST' && !signup[2]) || (method === 'PUT' && signup[2]))) {
      requireThat(access.isAdmin, 'Only administrators can add or edit signups.', 403)
      const result = await saveSignup(db, signup[1], signup[2], body)
      return json(result, method === 'POST' ? 201 : 200)
    }
    if (method === 'DELETE') {
      if (signup?.[2]) return json(await removeRecord(db, access, signup[1], signup[2], body))
      if (member) return json(await removeRecord(db, access, 'memberships', member[1], body))
      if (event) return json(await removeRecord(db, access, 'events', event[1], body))
    }
    if (method === 'PATCH' && member) {
      check('members', 'WRITE')
      const membershipId = numberOf(member[1])
      await review(db, membershipId, body, session.user_id)
      notify(ctx, env, membershipId)
      return json({ ok: true })
    }
    if (route === 'POST /api/admin/events' || (method === 'PUT' && event)) check('events', 'WRITE')
    if (route === 'POST /api/admin/events') return json(await saveEvent(db, body), 201)
    if (method === 'PUT' && event) return json(await saveEvent(db, body, numberOf(event[1])))
    if (photo && (method === 'PUT' || method === 'DELETE')) {
      check('trustees', method === 'DELETE' ? 'DELETE' : 'WRITE')
      await savePortrait(db, photo[1], body, session.user_id, method === 'DELETE')
      return json({ ok: true })
    }
    if (route === 'POST /api/admin/trustees') {
      check('trustees', 'WRITE')
      return json(await addTrustee(db, body, session.user_id), 201)
    }
    const trustee = /^\/api\/admin\/trustees\/([a-z0-9-]+)$/.exec(path)
    if (method === 'DELETE' && trustee) {
      requireThat(access.isSuperAdmin, 'Only a Super-Admin can remove a trustee.', 403)
      await removeTrustee(db, trustee[1], body, session.user_id)
      return json({ ok: true })
    }
    if (route === 'PUT /api/admin/offices') {
      requireThat(canAssign || canVacate, 'Committee changes unavailable.', 403)
      await saveOffices(db, body, session.user_id, canAssign, canVacate)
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
    if (url.protocol === 'http:' && ['telanganastl.org', 'www.telanganastl.org'].includes(url.hostname)) {
      url.protocol = 'https:'
      return Response.redirect(url.href, 308)
    }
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
