import { digest, emailOf, hex, json, query, requireThat } from './common.js'
import { verifyPassword } from './passwords.js'
import { openLogin } from './login-challenge.js'
import { portalIds } from './access.js'

const lifetime = 8 * 3600
const cookie = (value, seconds) =>
  `__Host-tags=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${seconds}`

export async function login(request, env, body) {
  const db = env.DB
  const email = emailOf(body.email)
  const submitted = await openLogin(request, env, body, email)
  const account = await verifyPassword(db, email, submitted)
  if (account?.temporary) return json({ mustChangePassword: true })
  const agent = request.headers.get('User-Agent')?.slice(0, 240) ?? null
  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  const issued = account && await query(
    db,
    `INSERT INTO login_sessions
      (user_id, token_hash, idle_timeout_seconds, expires_at, user_agent)
    SELECT user_id, ?, 1800, unixepoch()+?, ? FROM user_accounts
    WHERE login_email=? AND password_hash=? AND verified_at IS NOT NULL
      AND disabled_at IS NULL AND user_id IN (${portalIds}) RETURNING id`,
    await digest(token),
    lifetime,
    agent,
    email,
    account.hash,
  ).first()
  if (!issued) {
    await query(
      db,
      `INSERT INTO login_failures (user_id,reason,user_agent)
      VALUES ((SELECT user_id FROM user_accounts WHERE login_email=?), 'invalid_credentials',?)`,
      email,
      agent,
    ).run()
    requireThat(false, 'Check your email and password. If your temporary password expired, request a reset.', 401)
  }
  return json({ ok: true }, 200, cookie(token, lifetime))
}

export async function authorize(request, db, logout) {
  const token = /(?:^|;\s*)__Host-tags=([0-9a-f]{64})(?:;|$)/.exec(request.headers.get('Cookie') || '')?.[1]
  const session =
    token &&
    (await query(
      db,
      `UPDATE login_sessions
    SET ${logout ? "ended_at=unixepoch(), end_reason='logout'" : 'last_seen_at=unixepoch()'}
    WHERE token_hash=? AND ended_at IS NULL
      AND unixepoch() < min(expires_at, last_seen_at+idle_timeout_seconds)
      AND user_id IN (SELECT user_id FROM user_accounts WHERE disabled_at IS NULL
        AND verified_at IS NOT NULL AND user_id IN (${portalIds}))
    RETURNING id, user_id, min(expires_at,last_seen_at+idle_timeout_seconds) AS deadline`,
      await digest(token),
    ).first())
  if (logout) return json({ ok: true }, 200, cookie('', 0))
  requireThat(session, 'Please sign in to continue.', 401)
  return session
}
