import { numberOf, query, requireThat } from './common.js'

const signupTables = { rsvps: 'event_rsvps', volunteers: 'volunteers', pledges: 'contribution_pledges' }

// The guarded DELETE and its dependent cleanup triggers commit together.
export async function removeRecord(db, access, kind, key, body) {
  requireThat(access.isSuperAdmin, 'Only a Super-Admin can permanently delete these records.', 403)
  requireThat(body.confirm === true, 'Confirm permanent deletion.')
  let statement
  if (kind === 'memberships') {
    requireThat(['approved', 'cancelled'].includes(body.status), 'Only approved or declined terms can be deleted.', 409)
    statement = query(db,
      'DELETE FROM memberships WHERE id=? AND status=? AND user_id=? AND membership_year=? RETURNING id',
      numberOf(key), body.status, numberOf(body.userId), numberOf(body.year),
    )
  } else if (kind === 'events') {
    requireThat(body.revision === null || typeof body.revision === 'string')
    requireThat(Number.isSafeInteger(body.signupVersion) && body.signupVersion >= 0)
    const id = numberOf(key)
    requireThat(
      !(await query(db, 'SELECT 1 FROM contributions WHERE event_id=?', id).first()),
      'This event has received donations. Keep the event and unpublish it instead.', 409,
    )
    statement = query(db,
      `DELETE FROM events WHERE id=? AND revision IS ? AND signup_version=?
       AND NOT EXISTS (SELECT 1 FROM contributions WHERE event_id=events.id) RETURNING id`,
      id, body.revision, body.signupVersion,
    )
  } else {
    requireThat(Object.hasOwn(signupTables, kind))
    statement = query(db, `DELETE FROM ${signupTables[kind]} WHERE signup_key=? RETURNING signup_key`, key)
  }
  requireThat(await statement.first(), 'The record or its signups changed. Refresh before deleting.', 409)
  return { ok: true }
}
