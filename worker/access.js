import { actions, features, allPermissions, allowed } from '../src/content/permissions.js'
import { portraitUrl } from './portraits.js'
import { query, requireThat, field, emailOf, digest, hex, numberOf } from './common.js'

export const adminIds = `SELECT user_id FROM user_roles JOIN roles ON roles.id=role_id WHERE roles.name='Admin'`
export const portalIds = `${adminIds} UNION SELECT user_id FROM staff_access WHERE permissions<>'{}'`

export async function accessFor(db, id) {
  const row = await query(
    db,
    `SELECT a.user_id IN (${adminIds}) AS admin, s.permissions AS grants,
      u.first_name AS firstName, u.last_name AS lastName, a.login_email AS email,
      t.id AS trusteeId, t.photo_version AS photoVersion, t.photo IS NOT NULL AS hasPhoto
    FROM user_accounts a JOIN users u ON u.id=a.user_id
    LEFT JOIN staff_access s ON s.user_id=a.user_id
    LEFT JOIN trustees t ON t.id=a.trustee_id AND t.active=1
    WHERE a.user_id=? AND a.disabled_at IS NULL AND a.verified_at IS NOT NULL`,
    id,
  ).first()
  requireThat(row && (row.admin || (row.grants && row.grants !== '{}')), 'Please sign in again.', 401)
  const permissions = row.admin ? allPermissions : JSON.parse(row.grants)
  const { firstName, lastName, email } = row
  const profile = { firstName, lastName, email }
  if (row.hasPhoto) profile.photo = portraitUrl(row.trusteeId, row.photoVersion)
  return { isAdmin: Boolean(row.admin), permissions, profile }
}

export function enforce(access, feature, action) {
  requireThat(allowed(access.permissions, feature, action), 'You do not have access to this action.', 403)
}

function validate(value) {
  requireThat(value && typeof value === 'object' && !Array.isArray(value))
  for (const [feature, grants] of Object.entries(value)) {
    requireThat(
      Object.hasOwn(features, feature) &&
        Array.isArray(grants) &&
        grants.length > 0 &&
        grants.every((g) => actions.includes(g)) &&
        new Set(grants).size === grants.length,
      'Invalid permissions.',
    )
  }
  return JSON.stringify(value)
}

async function credential() {
  const key = hex(crypto.getRandomValues(new Uint8Array(32)))
  return { key, hash: 'key-v1:' + hex(await digest(key)) }
}

export async function listAccounts(db) {
  const { results } = await query(
    db,
    `SELECT s.user_id AS id,u.first_name AS firstName,u.last_name AS lastName,
    a.login_email AS email,a.trustee_id AS trusteeId,s.permissions,s.revision FROM staff_access s JOIN user_accounts a ON s.user_id=a.user_id
    JOIN users u ON u.id=s.user_id WHERE s.user_id NOT IN (${adminIds}) ORDER BY a.login_email`,
  ).all()
  return { accounts: results.map((row) => ({ ...row, permissions: JSON.parse(row.permissions) })) }
}

async function activeTrustee(db, id) {
  const row = await query(
    db,
    'SELECT id FROM trustees WHERE id=? AND active=1',
    field(id, 'trustee', 120),
  ).first()
  requireThat(row, 'Choose an active trustee.')
  return row.id
}

export async function linkPortrait(db, id, body) {
  const trusteeId = body.trusteeId === null ? null : await activeTrustee(db, body.trusteeId)
  const updated = await query(
    db,
    `UPDATE user_accounts SET trustee_id=?
    WHERE user_id=? AND user_id IN (SELECT user_id FROM staff_access)
    AND user_id NOT IN (${adminIds}) RETURNING user_id`,
    trusteeId,
    id,
  ).first()
  requireThat(updated, 'Staff account unavailable. Refresh and try again.', 409)
  return { ok: true }
}

export async function createAccount(db, body, admin) {
  const permissions = validate(body.permissions)
  requireThat(permissions !== '{}', 'Select at least one permission.')
  const first = field(body.firstName, 'first name', 80)
  const last = field(body.lastName, 'last name', 80)
  requireThat(!/[\p{Cc}\p{Cf}]/u.test(first + last), 'Check the name.')
  const email = emailOf(body.email)
  const trusteeId =
    body.trusteeId !== undefined
      ? await activeTrustee(db, body.trusteeId)
      : ((
          await query(
            db,
            'SELECT id FROM trustees WHERE active=1 AND name_key=?',
            (first + ' ' + last).normalize('NFC').replace(/\s+/g, ' ').toLowerCase(),
          ).first()
        )?.id ?? null)
  const { key, hash } = await credential()
  // Create a separate identity. Never attach a credential to an unverified public registration.
  const [, , created] = await db.batch([
    query(
      db,
      `INSERT INTO users(first_name,last_name,email) SELECT ?,?,?
      WHERE NOT EXISTS(SELECT 1 FROM user_accounts WHERE login_email=?)`,
      first,
      last,
      email,
      email,
    ),
    query(
      db,
      `INSERT INTO user_accounts(user_id,login_email,verified_at,password_hash,trustee_id)
      SELECT last_insert_rowid(),?,unixepoch(),?,? WHERE NOT EXISTS(SELECT 1 FROM user_accounts WHERE login_email=?)`,
      email,
      hash,
      trusteeId,
      email,
    ),
    query(
      db,
      `INSERT INTO staff_access(user_id,permissions,updated_by)
      SELECT user_id,?,? FROM user_accounts WHERE login_email=? AND password_hash=? RETURNING user_id AS id`,
      permissions,
      admin,
      email,
      hash,
    ),
  ])
  requireThat(created.results.length, 'That email already has a sign-in.', 409)
  return { id: created.results[0].id, key }
}

export async function changeAccount(db, id, body, admin, rotate) {
  const revision = numberOf(body.revision)
  const next = rotate ? await credential() : null
  const where = `user_id=? AND revision=? AND user_id NOT IN (${adminIds})`
  const update = query(
    db,
    `UPDATE staff_access SET permissions=coalesce(?,permissions),revision=revision+1,
    updated_at=unixepoch(),updated_by=? WHERE ${where} RETURNING user_id`,
    rotate ? null : validate(body.permissions),
    admin,
    id,
    revision,
  )
  const result = await db.batch([
    ...(rotate
      ? [
          query(
            db,
            `UPDATE user_accounts SET password_hash=? WHERE user_id IN
      (SELECT user_id FROM staff_access WHERE ${where})`,
            next.hash,
            id,
            revision,
          ),
        ]
      : []),
    update,
  ])
  requireThat(result.at(-1).results.length, 'Account unavailable or changed. Refresh and try again.', 409)
  return rotate ? { key: next.key } : { ok: true }
}
