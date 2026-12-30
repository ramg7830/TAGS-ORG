import { passwordError } from '../src/login.js'
import { portalIds, superIds } from './access.js'
import { digest, emailOf, hex, json, query, requireThat } from './common.js'
import { emailResetLink } from './signin-email.js'
import { openLogin } from './login-challenge.js'

const enabled = `verified_at IS NOT NULL AND disabled_at IS NULL AND user_id IN (${portalIds})`
const canChangePassword = `${enabled} AND user_id NOT IN (${superIds})`
const randomHex = (size) => hex(crypto.getRandomValues(new Uint8Array(size)))

// Only user-chosen passwords use this format. Old keys and random temporary
// passwords have distinct formats and cannot be mistaken for personal passwords.
async function passwordHash(password, salt = randomHex(16)) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bytes = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: encoder.encode(salt) },
    key,
    256,
  )
  return 'pbkdf2-sha256-v1:' + salt + ':' + hex(bytes)
}

export async function verifyPassword(db, email, password) {
  const account = await query(db,
    `SELECT user_id,password_hash,user_id IN (${superIds}) AS superAdmin
     FROM user_accounts WHERE login_email=? AND ${enabled}`, email,
  ).first()
  const [kind, parameter] = account?.password_hash.split(':') ?? []
  let candidate
  if (kind === 'temporary-v1') {
    // Accept previously issued temporary passwords until their original expiry.
    if (Number(parameter) <= Date.now() / 1000 || !/^(?:[0-9]{1,3}-)?[a-f0-9]{32}$/.test(password)) return null
    candidate = 'temporary-v1:' + parameter + ':' + hex(await digest(password))
  } else if (kind === 'key-v1') {
    if (!/^[a-f0-9]{64}$/.test(password)) return null
    candidate = 'key-v1:' + hex(await digest(password))
  } else {
    candidate = await passwordHash(password, parameter)
  }
  if (!account || candidate !== account.password_hash) return null
  return {
    id: account.user_id,
    hash: candidate,
    temporary: kind === 'temporary-v1',
    isSuperAdmin: Boolean(account.superAdmin),
  }
}

export async function sendReset(env, email) {
  const db = env.DB
  const token = randomHex(32)
  const hash = await digest(token)
  // Reserve a per-account delivery slot before contacting the provider.
  const row = await query(db,
    `INSERT INTO auth_tokens(user_id,purpose,token_hash,expires_at)
     SELECT a.user_id,'reset_password',?,unixepoch()+1800 FROM user_accounts a
     WHERE login_email=? AND ${canChangePassword}
       AND NOT EXISTS (SELECT 1 FROM auth_tokens t WHERE t.user_id=a.user_id
         AND t.purpose='reset_password' AND t.issued_at>unixepoch()-60)
     RETURNING id`, hash, email,
  ).first()
  if (!row) return
  try {
    await emailResetLink(env, email, token)
  } catch (error) {
    await query(db, 'DELETE FROM auth_tokens WHERE id=? AND token_hash=?', row.id, hash).run()
    throw error
  }
}

const resetOwner = `SELECT user_id FROM auth_tokens
  WHERE token_hash=? AND purpose='reset_password' AND consumed_at IS NULL AND revoked_at IS NULL
  AND issued_at<=unixepoch() AND expires_at>unixepoch() AND user_id NOT IN (${superIds})`
const invalidLink = 'This link is invalid or expired. Request another password reset.'

export async function updatePassword(request, env, body, path, session) {
  const db = env.DB
  const reset = path === 'password/reset'
  const setup = path === 'password/setup'
  const email = reset ? '' : emailOf(body.email)
  const { key, newPassword } = await openLogin(request, env, body, email, path)
  const error = passwordError(newPassword)
  requireThat(!error, error)
  let where, params
  if (reset) {
    requireThat(/^[0-9a-f]{64}$/.test(key), invalidLink)
    const tokenHash = await digest(key)
    requireThat(await query(db, resetOwner, tokenHash).first(), invalidLink)
    where = `user_id=(${resetOwner})`
    params = [tokenHash]
  } else {
    const account = await verifyPassword(db, email, key)
    if (setup) {
      requireThat(account?.temporary, 'Check your email and temporary password, or request a reset.')
    } else {
      requireThat(account && account.id === session.user_id, 'Check your current password.')
    }
    requireThat(!account.isSuperAdmin, 'Super-Admin passwords cannot be changed.', 403)
    requireThat(key !== newPassword, 'Choose a different password.')
    where = 'user_id=? AND password_hash=?'
    params = [account.id, account.hash]
    if (!setup) {
      where += ` AND EXISTS (SELECT 1 FROM login_sessions WHERE id=? AND ended_at IS NULL
        AND unixepoch()<min(expires_at,last_seen_at+idle_timeout_seconds))`
      params.push(session.id)
    }
  }
  // The existing invalidate_account_access trigger ends sessions and revokes
  // every outstanding link, including this one, in the same SQL statement.
  const changed = await query(db,
    `UPDATE user_accounts SET password_hash=? WHERE ${where} AND ${canChangePassword} RETURNING user_id`,
    await passwordHash(newPassword), ...params,
  ).first()
  requireThat(changed, reset ? invalidLink : 'Account changed. Sign in again.')
  return json({ ok: true })
}
