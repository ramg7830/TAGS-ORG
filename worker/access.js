import { actions, features, allPermissions, allowed } from '../src/content/permissions.js'
import { portraitUrl } from './portraits.js'
import { emailTemporaryPassword } from './signin-email.js'
import { query, requireThat, field, emailOf, numberOf } from './common.js'

const roleIds = 'SELECT user_id FROM user_roles JOIN roles ON roles.id=role_id WHERE roles.name'
export const superIds = `${roleIds}='Super-Admin'`
const adminIds = `${roleIds} IN ('Admin','Super-Admin')`
export const portalIds = `${adminIds} UNION SELECT user_id FROM staff_access WHERE permissions<>'{}'`

export async function accessFor(db, id) {
  const row = await query(
    db,
    `SELECT a.user_id IN (${adminIds}) AS admin, a.user_id IN (${superIds}) AS superAdmin, s.permissions AS grants,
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
  return { isAdmin: Boolean(row.admin), isSuperAdmin: Boolean(row.superAdmin), permissions, profile }
}

export function enforce(access, feature, action) {
  requireThat(allowed(access.permissions, feature, action), 'You do not have access to this action.', 403)
}

function validate(value, isSuperAdmin, previous = {}) {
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
  if (!isSuperAdmin) {
    requireThat(
      Object.keys(features).every((key) => allowed(value, key, 'DELETE') === allowed(previous, key, 'DELETE')),
      'Only a Super-Admin can change DELETE permissions.',
      403,
    )
  }
  return JSON.stringify(value)
}

export async function listAccounts(db, isSuperAdmin) {
  const { results } = await query(
    db,
    `SELECT s.user_id AS id,u.first_name AS firstName,u.last_name AS lastName,
    a.login_email AS email,a.trustee_id AS trusteeId,s.permissions,s.revision,
    s.user_id IN (${adminIds}) AS isAdmin
    FROM staff_access s JOIN user_accounts a ON s.user_id=a.user_id
    JOIN users u ON u.id=s.user_id WHERE s.user_id NOT IN (${isSuperAdmin ? superIds : adminIds})
    AND a.disabled_at IS NULL ORDER BY a.login_email`,
  ).all()
  return {
    accounts: results.map((row) => ({
      ...row,
      isAdmin: Boolean(row.isAdmin),
      permissions: JSON.parse(row.permissions),
    })),
  }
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

export async function createAccount(env, body, admin, isSuperAdmin) {
  const db = env.DB
  const permissions = validate(body.permissions, isSuperAdmin)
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
  const existing = await query(db, 'SELECT 1 FROM user_accounts WHERE login_email=?', email).first()
  requireThat(!existing, 'That email already has a sign-in.', 409)
  const hash = await emailTemporaryPassword(env, email)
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
  return { id: created.results[0].id, emailAccepted: true }
}

const staffWhere = `user_id=? AND revision=? AND user_id NOT IN (${adminIds})`
const changedMessage = 'Account unavailable or changed. Refresh and try again.'

export async function changeAccount(db, id, body, admin, isSuperAdmin) {
  const revision = numberOf(body.revision)
  const current = await query(db, `SELECT permissions FROM staff_access WHERE ${staffWhere}`, id, revision).first()
  requireThat(current, changedMessage, 409)
  const permissions = validate(body.permissions, isSuperAdmin, JSON.parse(current.permissions))
  requireThat(isSuperAdmin || permissions !== '{}', 'Only a Super-Admin can revoke all access.', 403)
  const result = await query(
    db,
    `UPDATE staff_access SET permissions=?,revision=revision+1,
    updated_at=unixepoch(),updated_by=? WHERE ${staffWhere} RETURNING user_id`,
    permissions,
    admin,
    id,
    revision,
  ).first()
  requireThat(result, changedMessage, 409)
  return { ok: true }
}

export async function replaceKey(env, id, body, admin) {
  const db = env.DB
  const revision = numberOf(body.revision)
  const account = await query(
    db,
    `SELECT login_email,password_hash FROM user_accounts WHERE disabled_at IS NULL
    AND user_id IN (SELECT user_id FROM staff_access WHERE ${staffWhere})`,
    id,
    revision,
  ).first()
  requireThat(account, changedMessage, 409)
  const hash = await emailTemporaryPassword(env, account.login_email, true)
  // Recheck the recipient and revision after the network call, inside the same transaction.
  const [updated] = await db.batch([
    query(
      db,
      `UPDATE user_accounts SET password_hash=? WHERE login_email=? AND password_hash=? AND disabled_at IS NULL
      AND user_id IN (SELECT user_id FROM staff_access WHERE ${staffWhere}) RETURNING user_id`,
      hash,
      account.login_email,
      account.password_hash,
      id,
      revision,
    ),
    query(
      db,
      `UPDATE staff_access SET revision=revision+1,updated_at=unixepoch(),updated_by=?
      WHERE user_id=? AND EXISTS(SELECT 1 FROM user_accounts WHERE user_id=? AND password_hash=?)`,
      admin,
      id,
      id,
      hash,
    ),
  ])
  requireThat(
    updated.results.length,
    'Account changed. The temporary password was not activated. Refresh and try again.',
    409,
  )
  return { ok: true, emailAccepted: true }
}

// Only staff and ordinary Admins are manageable, even with a direct request by ID.
const manageable = `SELECT s.user_id FROM staff_access s JOIN user_accounts a ON a.user_id=s.user_id
  WHERE s.user_id=? AND s.revision=? AND a.disabled_at IS NULL AND s.user_id NOT IN (${superIds})`

export async function setAdminRole(db, id, body) {
  requireThat(typeof body.isAdmin === 'boolean', 'Choose whether to grant Admin access.')
  const sql = body.isAdmin
    ? `INSERT INTO user_roles(user_id,role_id)
       SELECT user_id,id FROM (${manageable}),roles WHERE name='Admin' AND user_id NOT IN (${adminIds})`
    : `DELETE FROM user_roles WHERE user_id IN (${manageable}) AND role_id=(SELECT id FROM roles WHERE name='Admin')`
  const result = await query(db, sql + ' RETURNING user_id', id, numberOf(body.revision)).first()
  requireThat(result, changedMessage, 409)
  return { ok: true }
}

export async function deleteAccount(db, id, body) {
  const result = await query(
    db,
    `DELETE FROM staff_access WHERE user_id IN (${manageable}) RETURNING user_id`,
    id,
    numberOf(body.revision),
  ).first()
  requireThat(result, changedMessage, 409)
  return { ok: true }
}
