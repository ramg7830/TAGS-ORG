import { field, numberOf, query, requireThat } from './common.js'
import { manualContact, pledgeCents, signupBatch, volunteerGroups } from './community.js'

const tables = { rsvps: 'event_rsvps', volunteers: 'volunteers', pledges: 'contribution_pledges' }
const stale = 'This signup or event changed. Refresh the list and try again.'

// Admins can record offline signups for past events and drafts. Keep the
// selected event fixed and check its revision again in the write transaction.
export async function saveSignup(db, kind, signupKey, body) {
  const table = tables[kind]
  const general = kind === 'pledges' && body.eventId === 'general'
  const eventId = general ? null : numberOf(body.eventId)
  const event = general ? null : await query(db,
    'SELECT revision, asks_bathukamma FROM events WHERE id=?', eventId,
  ).first()
  requireThat(general || (event && event.revision === body.revision), stale, 409)
  const scope = kind === 'volunteers'
    ? 'event_volunteer_group_id IN (SELECT id FROM event_volunteer_groups WHERE event_id=?)'
    : 'event_id IS ?'
  const original = signupKey && await query(db,
    `SELECT s.user_id,s.member_id,u.first_name,u.last_name,u.email,u.phone
       ${kind === 'volunteers' ? ',s.event_volunteer_group_id' : ''}
     FROM ${table} s JOIN users u ON u.id=s.user_id WHERE s.signup_key=? AND ${scope}`,
    signupKey, eventId,
  ).first()
  requireThat(!signupKey || original, stale, 409)

  let groupIds
  const values = { comments: field(body.comments, 'comments', 600, false) }
  if (kind === 'rsvps') {
    values.attendee_count = numberOf(body.attendees, 100)
    requireThat(typeof body.bringing === 'boolean' || body.bringing == null)
    values.bringing_bathukamma = event.asks_bathukamma ? Number(body.bringing === true) : null
  } else if (kind === 'volunteers') {
    if (!original) groupIds = await volunteerGroups(db, body, eventId, 409)
    else {
      requireThat(body.groupIds === undefined, 'Edit one volunteer assignment at a time.')
      const groupId = numberOf(body.groupId)
      // A closed group can be kept when correcting an existing entry.
      if (original.event_volunteer_group_id !== groupId) {
        requireThat(await query(db,
          'SELECT 1 FROM event_volunteer_groups WHERE id=? AND event_id=? AND is_open=1', groupId, eventId,
        ).first(), 'Choose an open volunteer group for this event.', 409)
      }
      values.event_volunteer_group_id = groupId
    }
  } else {
    values.amount_cents = pledgeCents(body)
    if (!original) {
      requireThat(typeof body.requestId === 'string' && /^[a-f0-9-]{36}$/.test(body.requestId))
      values.request_id = 'admin:' + body.requestId
    }
  }
  if (!original && kind !== 'volunteers') values.event_id = eventId

  // Reassign just this entry when the contact changes. Never edit shared
  // user data or infer a different member when only the signup was edited.
  const batch = []
  const sameContact = original && original.first_name === body.firstName && original.last_name === body.lastName &&
    original.email === body.email && original.phone === body.phone
  const expected = field(body.linkMemberRef, 'Member ID', 64, false)
  const reuse = sameContact && (!expected || expected === original.member_id)
  const contact = reuse
    ? { key: original.user_id, person: '?', memberRef: original.member_id }
    : await manualContact(db, body, kind, batch, body.memberSelected === true ? expected : undefined)
  requireThat(!expected || contact.memberRef === expected,
    'Membership details changed. Refresh and check the contact before saving.', 409)
  const fields = Object.keys(values)
  const args = [contact.key, contact.memberRef, ...Object.values(values)]
  const guard = general ? '1' : 'EXISTS (SELECT 1 FROM events WHERE id=? AND revision IS ?)'
  const guardArgs = general ? [] : [eventId, event.revision]
  const writeIndex = batch.length
  if (original) {
    // Rotate the key so stale edits and open deletion dialogs cannot target the updated record.
    const nextKey = crypto.randomUUID().replaceAll('-', '')
    batch.push(query(db,
      `UPDATE ${table} SET user_id=${contact.person},member_id=?,${fields.map((name) => name + '=?').join(',')},
       signup_key=? WHERE signup_key=? AND ${guard} RETURNING signup_key`,
      ...args, nextKey, signupKey, ...guardArgs,
    ))
    if (eventId) batch.push(query(db,
      `UPDATE events SET signup_version=signup_version+1
       WHERE id=? AND EXISTS (SELECT 1 FROM ${table} WHERE signup_key=?)`, eventId, nextKey,
    ))
    if (!reuse) batch.push(query(db,
      'DELETE FROM users WHERE id=(SELECT id FROM unused_guests WHERE id=?)', original.user_id,
    ))
  } else if (groupIds) {
    for (const id of groupIds) batch.push(query(db,
      `INSERT INTO volunteers(user_id,member_id,comments,event_volunteer_group_id)
       SELECT ${contact.person},?,?,? WHERE ${guard} RETURNING user_id`,
      ...args, id, ...guardArgs,
    ))
  } else {
    batch.push(query(db,
      `INSERT INTO ${table}(user_id,member_id,${fields.join(',')})
       SELECT ${contact.person},?,${fields.map(() => '?').join(',')} WHERE ${guard} RETURNING user_id`,
      ...args, ...guardArgs,
    ))
  }
  // A concurrent change can cause a guarded write to skip the new guest.
  if (writeIndex) batch.push(query(db,
    'DELETE FROM users WHERE guest_key=? AND id IN (SELECT id FROM unused_guests WHERE id=users.id)', contact.key,
  ))
  const result = await signupBatch(db, batch)
  requireThat(result[writeIndex].results.length, stale, 409)
  return { ok: true, memberRef: contact.memberRef }
}
