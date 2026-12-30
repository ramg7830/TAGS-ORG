import { superIds } from './access.js'
import { approvalReason, validDeclineReason } from '../src/content/membership.js'
import { retryWindow } from './membership-email.js'
import { reminderEligible } from './renewals.js'
import { decodePortrait, portraitUrl } from './portraits.js'
import { apply, lookup, matchMember, normalizedName } from './members.js'
import { field, emailOf, query, requireThat, numberOf, digest, hex } from './common.js'
import { stLouisDate, isEventDate } from '../src/content/events.js'
import { committee } from '../src/content/organization.js'

export async function catalog(db, admin = false, superAdmin = false) {
  const where = admin ? '' : 'WHERE e.published=1 AND e.event_date>=?'
  const [events, offices, trustees] = await db.batch([
    query(
      db,
      `SELECT e.id,t.name AS title,e.event_date AS date,e.event_time AS time,
      e.venue,e.details,e.asks_bathukamma AS bathukamma,e.published
      ${admin ? ',e.revision' : ''}
      ${superAdmin ? `,e.signup_version AS signupVersion,
        (SELECT count(*) FROM event_rsvps WHERE event_id=e.id) AS rsvpCount,
        (SELECT count(*) FROM volunteer_roster WHERE event_id=e.id) AS volunteerCount,
        (SELECT count(*) FROM contribution_pledges WHERE event_id=e.id) AS pledgeCount,
        EXISTS(SELECT 1 FROM contributions WHERE event_id=e.id) AS hasDonations` : ''},
      (SELECT json_group_array(json_object('id',id,'name',name))
       FROM event_volunteer_groups WHERE event_id=e.id AND is_open=1) AS groups
      FROM events e JOIN event_types t ON t.id=e.event_type_id ${where}
      ORDER BY e.event_date,e.id`,
      ...(admin ? [] : [stLouisDate()]),
    ),
    query(
      db,
      `SELECT o.title AS role, t.id, coalesce(t.name,'') AS name, o.revision
      FROM trustee_offices o LEFT JOIN trustees t ON t.id=o.trustee_id AND t.active=1
      ORDER BY o.rowid`,
    ),
    query(
      db,
      `SELECT id,name,photo_version,photo IS NOT NULL AS hasPhoto
       FROM trustees WHERE active=1 ORDER BY rowid`,
    ),
  ])
  return {
    events: events.results.map((e) => ({ ...e, groups: JSON.parse(e.groups) })),
    trustees: trustees.results.map(({ id, name, photo_version, hasPhoto }) => ({
      id,
      name,
      ...(hasPhoto ? { photo: portraitUrl(id, photo_version) } : {}),
      ...(admin ? { photoVersion: photo_version } : {}),
    })),
    committee: offices.results.map(({ id, role, name }) => ({ id, role, name })),
    ...(admin && { revision: offices.results[0].revision }),
  }
}

export async function addTrustee(db, body, adminId) {
  const name = field(body.name, 'trustee name', 120).normalize('NFC').replace(/\s+/g, ' ')
  requireThat(/\p{L}/u.test(name) && !/[\p{Cc}<>]/u.test(name), 'Enter the trustee’s full name.')
  const photo = body.photo == null ? null : decodePortrait(body.photo)
  // Restore returning trustees under their original ID so portraits still match.
  const trustee = await query(
    db,
    `INSERT INTO trustees(id,name,name_key,updated_by,photo,photo_version) VALUES(?,?,?,?,?,?)
     ON CONFLICT(name_key) DO UPDATE SET name=excluded.name,active=1,
       photo=coalesce(excluded.photo, trustees.photo),
       photo_version=trustees.photo_version+excluded.photo_version,
       updated_by=excluded.updated_by,updated_at=unixepoch()
     WHERE trustees.active=0 RETURNING id,name`,
    crypto.randomUUID(),
    name,
    name.toLowerCase(),
    adminId,
    photo,
    photo ? 1 : 0,
  ).first()
  requireThat(trustee, 'This name is already on the trustee list.', 409)
  return trustee
}

export async function removeTrustee(db, id, body, adminId) {
  // Recheck the role and the displayed office assignments at write time.
  const removed = await query(
    db,
    `UPDATE trustees SET active=0,updated_at=unixepoch(),updated_by=?
     WHERE id=? AND active=1 AND (SELECT revision FROM trustee_offices LIMIT 1)=?
       AND ? IN (${superIds})
     RETURNING id`,
    adminId,
    id,
    numberOf(body.revision),
    adminId,
  ).first()
  requireThat(removed, 'The team has changed. Refresh and review the current assignments.', 409)
}

export async function saveOffices(db, body, adminId, write, remove) {
  const { assignments, revision } = body
  requireThat(Array.isArray(assignments) && assignments.length === committee.length)
  const current = (await query(db, 'SELECT trustee_id FROM trustee_offices ORDER BY rowid').all()).results
  for (const [i, row] of current.entries()) {
    if (row.trustee_id !== assignments[i]) {
      requireThat(assignments[i] === null ? remove : write, 'You cannot make that office change.', 403)
    }
  }
  const filled = assignments.filter((id) => id !== null)
  const { results } = await query(db, 'SELECT id FROM trustees WHERE active=1').all()
  const activeIds = new Set(results.map((t) => t.id))
  requireThat(
    filled.every((id) => activeIds.has(id)),
    'Choose a current trustee from the list.',
  )
  requireThat(new Set(filled).size === filled.length, 'Assign each trustee to only one office.')
  // Clear and reassign as one transaction, allowing direct role swaps.
  const result = await db.batch([
    query(db, 'UPDATE trustee_offices SET trustee_id=NULL WHERE revision=?', numberOf(revision)),
    ...committee.map(({ role }, i) =>
      query(
        db,
        `UPDATE trustee_offices SET
      trustee_id=?, revision=revision+1,updated_by=? WHERE title=? AND revision=?`,
        assignments[i],
        adminId,
        role,
        revision,
      ),
    ),
  ])
  requireThat(result[0].meta.changes, 'Offices changed elsewhere. Refresh and try again.', 409)
}

export async function saveEvent(db, body, id) {
  const title = field(body.title, 'event name', 100)
  requireThat(
    typeof body.published === 'boolean' && typeof body.bathukamma === 'boolean',
    'Check event options.',
  )
  if (id)
    requireThat(
      typeof body.revision === 'string' && body.revision.length === 36,
      'Reload the event before editing.',
    )
  requireThat(isEventDate(body.date), 'Choose a valid event date.')
  const time = field(body.time, 'time', 5, false)
  requireThat(!time || /^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Enter a valid start time.')
  const venue = field(body.venue, 'location', 200, false)
  const details = field(body.details, 'description', 1500, false)
  const groups = field(body.groups, 'groups', 600, false)
    .split(',')
    .map((g) => g.trim())
    .filter(Boolean)
  requireThat(
    groups.length <= 12 &&
      groups.every((g) => g.length <= 50) &&
      new Set(groups.map((g) => g.toLowerCase())).size === groups.length,
    'Use up to 12 different groups, each 50 characters or less.',
  )
  const rev = crypto.randomUUID()
  const params = [
    title,
    body.date,
    time,
    venue,
    details,
    Number(body.published === true),
    Number(body.bathukamma === true),
    rev,
  ]
  const type = '(SELECT id FROM event_types WHERE name=?)'
  const result = await db.batch([
    query(db, 'INSERT OR IGNORE INTO event_types(name) VALUES (?)', title),
    id
      ? query(
          db,
          `UPDATE events SET event_type_id=${type},event_date=?,event_time=?,venue=?,
        details=?,published=?,asks_bathukamma=?,revision=? WHERE id=? AND revision IS ? RETURNING id`,
          ...params,
          id,
          body.revision ?? null,
        )
      : query(
          db,
          `INSERT INTO events(id,event_type_id,event_date,event_time,venue,details,published,
        asks_bathukamma,revision) VALUES (
          (SELECT max(highest,coalesce((SELECT max(id) FROM events),0))+1 FROM retired_numbers WHERE kind='events'),
          ${type},?,?,?,?,?,?,?) RETURNING id`,
          ...params,
        ),
    query(
      db,
      `UPDATE event_volunteer_groups SET is_open=0 WHERE event_id=
      (SELECT id FROM events WHERE revision=?)`,
      rev,
    ),
    ...groups.map((g) =>
      query(
        db,
        `INSERT INTO event_volunteer_groups(event_id,name)
      SELECT id,? FROM events WHERE revision=? ON CONFLICT(event_id,name)
      DO UPDATE SET is_open=1,name=excluded.name`,
        g,
        rev,
      ),
    ),
  ])
  requireThat(result[1].results.length, 'Event changed elsewhere. Refresh and try again.', 409)
  return result[1].results[0]
}

export async function membershipList(db) {
  const rows = (
    await query(
      db,
      `SELECT m.id, m.user_id AS userId, m.membership_type AS plan, m.membership_year AS year,
      m.submitted_at AS submittedAt, m.linked_member AS linkedMember,
      (${reminderEligible}) AS reminderEligible,
      m.amount_due_cents AS amountDueCents, m.applicant_age AS age, m.applicant_gender AS gender,
      (SELECT json_group_array(json_object('firstName',f.first_name,'lastName',f.last_name,
        'age',f.age,'gender',f.gender) ORDER BY f.position)
        FROM membership_family_members f WHERE f.membership_id=m.id) AS familyMembers,
      (SELECT json_group_object(q.kind, CASE
        WHEN q.accepted_at IS NOT NULL THEN 'accepted'
        WHEN q.next_attempt_at IS NULL OR q.created_at<=unixepoch()-? THEN 'failed'
        WHEN q.next_attempt_at<=unixepoch() THEN 'queued' ELSE 'processing' END)
        FROM membership_emails q WHERE q.membership_id=m.id AND q.kind<>'approval') AS emails,
      m.status, m.comments, m.approval_reason AS approvalReason, m.decline_reason AS declineReason,
      u.first_name AS firstName,u.last_name AS lastName,u.email,u.phone,
      c.member_ref AS memberRef, m.payment_transaction_id AS transactionId,
      m.payment_method AS paymentMethod, m.cash_event AS cashEvent,
      p.transaction_id AS cashReceipt, p.amount_cents AS cashAmountCents, p.status AS cashStatus,
      receiver.first_name || ' ' || receiver.last_name AS receivedBy, m.reviewed_at AS reviewedAt,
      coalesce(decision.approver_name, reviewer.first_name || ' ' || reviewer.last_name) AS reviewedBy,
      a.street1,a.street2,a.city,a.county,a.state,a.zip,a.country
    FROM memberships m JOIN users u ON m.user_id=u.id
    LEFT JOIN addresses a ON a.id=coalesce(m.address_id, CASE WHEN m.linked_member=1 THEN u.address_id END)
    LEFT JOIN member_cards c ON c.user_id=u.id AND m.status<>'cancelled'
    LEFT JOIN membership_payments p ON p.membership_id=m.id AND p.payment_type='cash' AND p.received_by IS NOT NULL
    LEFT JOIN users receiver ON receiver.id=p.received_by
    LEFT JOIN users reviewer ON reviewer.id=m.reviewed_by
    -- Declines and older approvals also have the reviewer's name saved at decision time.
    LEFT JOIN membership_emails decision ON decision.membership_id=m.id
      AND decision.kind=CASE m.status WHEN 'cancelled' THEN 'decline_alert' WHEN 'approved' THEN 'approval' END
    ORDER BY m.status='pending' DESC, m.id DESC`,
      retryWindow,
    ).all()
  ).results
  return rows.map((row) => ({
    ...row,
    emails: JSON.parse(row.emails),
    familyMembers: JSON.parse(row.familyMembers),
  }))
}

function memberInitials(first, last) {
  return [first, last].map((name) => {
    const letter = name.normalize('NFC').match(/\p{L}/u)?.[0]
    requireThat(letter, 'Please include a letter in both first and last names.')
    return Array.from(letter.toUpperCase())[0]
  }).join('')
}

export async function review(db, id, { status, declineReason, cashReceived = false }, adminId) {
  requireThat(['approved', 'cancelled'].includes(status), 'Invalid decision.')
  const declining = status === 'cancelled'
  if (declining)
    requireThat(validDeclineReason(declineReason), 'Enter a decline reason of up to 500 characters.')
  const stale = 'This application is no longer pending. Refresh the list.'
  let initials = null
  if (!declining) {
    const applicant = await query(
      db,
      `SELECT first_name,last_name,m.payment_method FROM users u JOIN memberships m ON m.user_id=u.id
       WHERE m.id=? AND m.status='pending'`,
      id,
    ).first()
    requireThat(applicant, stale, 409)
    requireThat(
      cashReceived === (applicant.payment_method === 'cash'),
      'Check the payment method and confirm receipt of the correct payment before approving.',
      409,
    )
    initials = memberInitials(applicant.first_name, applicant.last_name)
  }
  try {
    const changed = await query(
      db,
      `UPDATE memberships SET status=?,reviewed_by=?,approval_reason=?,decline_reason=?,
        member_initials=?,reviewed_at=unixepoch()
      WHERE id=? AND status='pending' RETURNING id`,
      status,
      adminId,
      declining ? null : approvalReason,
      declining ? declineReason.trim() : null,
      initials,
      id,
    ).first()
    requireThat(changed, stale, 409)
  } catch (error) {
    if (error.message.includes('Payment already recorded'))
      requireThat(false, 'Payment already recorded. Review the payment before approving.', 409)
    if (error.message.includes('Member number limit reached'))
      requireThat(false, 'All four-digit member numbers for this year have been issued.', 409)
    throw error
  }
}

// Trustee roles are attached to contacts. The public trustee list has names only.
const trusteeRole = `EXISTS(SELECT 1 FROM user_roles r JOIN roles ON roles.id=r.role_id
  WHERE r.user_id=u.id AND roles.name='Trustee') AS trusteeRole`

function withAffiliation({ trusteeRole, ...row }, trusteeNames) {
  if (!row.member_id) return { ...row, affiliation: 'Volunteer' }
  const isTrustee = trusteeRole || trusteeNames.has(normalizedName(row.first_name + ' ' + row.last_name))
  return { ...row, affiliation: isTrustee ? 'BOD' : 'Member' }
}

export async function roster(db, id, keys, admin = false) {
  const signupKey = admin ? 'signup_key AS signupKey,' : ''
  // Match the directory's isActiveTerm across all approved years for this card.
  const year = Number(stLouisDate().slice(0, 4))
  const contact = `${signupKey}member_id,first_name,last_name,email,phone,comments,
    CASE WHEN member_id IS NULL THEN NULL
      WHEN EXISTS (SELECT 1 FROM member_cards c JOIN memberships m ON m.user_id=c.user_id
        WHERE c.member_ref=member_id AND m.status='approved'
        AND (m.membership_type='life' OR m.membership_year>=?)) THEN 'Active'
      ELSE 'Inactive' END AS memberStatus`
  const queries = {
    rsvps: query(
      db,
      `SELECT ${contact},attendee_count,bringing_bathukamma
      FROM event_rsvps JOIN users ON users.id=event_rsvps.user_id WHERE event_id=? ORDER BY last_name,first_name`,
      year, id,
    ),
    volunteers: query(
      db,
      `SELECT ${contact},${trusteeRole},g.name AS group_name,g.id AS group_id
      FROM volunteers v JOIN users u ON u.id=v.user_id
      JOIN event_volunteer_groups g ON g.id=v.event_volunteer_group_id WHERE g.event_id=? ORDER BY group_name,last_name`,
      year, id,
    ),
    pledges: query(
      db,
      `SELECT ${contact},${trusteeRole},amount_cents
      FROM contribution_pledges p JOIN users u ON p.user_id=u.id
      WHERE p.event_id IS ? ORDER BY p.id DESC`,
      year, id,
    ),
  }
  const statements = keys.map((key) => queries[key])
  if (keys.some((key) => key !== 'rsvps')) {
    statements.push(query(db, 'SELECT name_key FROM trustees WHERE active=1'))
  }
  const results = await db.batch(statements)
  const trusteeNames = new Set(results[keys.length]?.results.map((t) => t.name_key))
  return Object.fromEntries(keys.map((key, i) => {
    const rows = results[i].results
    return [key, key === 'rsvps' ? rows : rows.map((row) => withAffiliation(row, trusteeNames))]
  }))
}

export async function manualContact(db, body, kind, contactQueries, selectedRef) {
  const first = field(body.firstName, 'first name', 60)
  const last = field(body.lastName, 'last name', 60)
  if (kind === 'memberships') memberInitials(first, last)
  const email = emailOf(body.email)
  const phone = field(body.phone, 'phone', 25).replace(/[\s().+-]/g, '')
  requireThat(/^\d{7,15}$/.test(phone), 'Enter a valid phone number with an area code.')
  const guestKey = hex(
    await digest(JSON.stringify([first.toLowerCase(), last.toLowerCase(), email, phone])),
  )
  const match =
    kind === 'memberships' ? { guestKey } : await matchMember(db, first, last, email, phone, guestKey, selectedRef)
  if (match.memberRef) return { key: match.userId, person: '?', memberRef: match.memberRef }
  const key = match.guestKey
  contactQueries.push(
    query(
      db,
      `INSERT INTO users(first_name,last_name,email,phone,guest_key,name_key)
         VALUES(?,?,?,?,?,?) ON CONFLICT(guest_key) DO NOTHING`,
      first,
      last,
      email,
      phone,
      key,
      JSON.stringify([normalizedName(first), normalizedName(last)]),
    ),
  )
  return { key, person: '(SELECT id FROM users WHERE guest_key=?)', memberRef: null }
}

export function pledgeCents(body) {
  const amount = field(body.amount, 'pledge amount', 10)
  requireThat(
    /^\d{1,7}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0,
    'Enter a positive USD amount to the cent.',
  )
  return Math.round(Number(amount) * 100)
}

// Older forms submit a single groupId. Validate the entire selection before
// writing, then save every assignment in the same transaction.
export async function volunteerGroups(db, body, eventId, status = 400) {
  const selection = body.groupIds === undefined ? [body.groupId] : body.groupIds
  requireThat(Array.isArray(selection) && selection.length > 0 && selection.length <= 12 &&
    !(body.groupIds !== undefined && body.groupId !== undefined), 'Choose one or more volunteer groups.')
  const ids = selection.map((id) => numberOf(id))
  requireThat(new Set(ids).size === ids.length, 'Choose each volunteer group only once.')
  const { count } = await query(db,
    `SELECT count(*) AS count FROM event_volunteer_groups
     WHERE event_id=? AND is_open=1 AND id IN (SELECT value FROM json_each(?))`,
    eventId, JSON.stringify(ids),
  ).first()
  requireThat(count === ids.length, 'Choose open volunteer groups for this event.', status)
  return ids
}

export async function signupBatch(db, statements) {
  try {
    return await db.batch(statements)
  } catch (error) {
    if (/Duplicate RSVP|UNIQUE constraint failed: event_rsvps\./i.test(error.message))
      requireThat(false, 'An RSVP is already on file for this event. Contact TAGS to change it.', 409)
    if (/Duplicate volunteer|UNIQUE constraint failed: volunteers\./i.test(error.message))
      requireThat(false, 'A signup already exists for at least one selected group. No changes were saved. Select only new groups.', 409)
    if (/UNIQUE constraint failed: contribution_pledges\./i.test(error.message))
      requireThat(false, 'This pledge is already on file. Refresh the list to see it.', 409)
    if (/NOT NULL constraint failed: (event_rsvps\.event_id|volunteers\.event_volunteer_group_id)/i.test(error.message))
      requireThat(false, 'The event or group is no longer open. Refresh the page and try again.', 409)
    throw error
  }
}

// A private ID resolves to its existing user. Manual entry never updates the stored contact.
export async function submit(db, kind, body, session) {
  const comments = field(body.comments, 'comments', 600, false)
  const memberId = field(body.memberId, 'member details', 254, false)
  const contactQueries = []
  let key, person
  let memberRef = null
  if (memberId) {
    const verified = await lookup(db, memberId, kind, body.memberContact, session)
    // Another tab may have switched the browser to a different family member
    // with the same phone or email since this form was filled.
    if (verified.usedSession) {
      requireThat(
        Object.entries(verified.contact).every(
          ([name, value]) => body[name] === undefined || body[name] === value,
        ),
        'The saved contact has changed. Please look up your details again.',
        404,
      )
    }
    memberRef = verified.memberRef
    key = verified.userId
    person = '?'
  } else {
    const manual = await manualContact(db, body, kind, contactQueries)
    key = manual.key
    person = manual.person
    memberRef = manual.memberRef
  }
  const today = stLouisDate()
  const eventId =
    kind === 'memberships' || (kind === 'pledges' && !body.eventId) ? null : numberOf(body.eventId)
  const valid = 'SELECT id FROM events WHERE id=? AND published=1 AND event_date>=?'
  // The NOT NULL foreign keys also guard against events closing during a write.
  if (eventId)
    requireThat(await query(db, valid, eventId, today).first(), 'This event is no longer open.', 409)
  let insert
  if (kind === 'memberships') {
    return apply(db, body, person, key, contactQueries, today, comments, Boolean(memberId))
  } else if (kind === 'pledges') {
    const cents = pledgeCents(body)
    requireThat(typeof body.requestId === 'string' && /^[\da-f-]{36}$/.test(body.requestId))
    insert = query(
      db,
      `INSERT INTO contribution_pledges(user_id,member_id,event_id,amount_cents,comments,request_id)
      SELECT ${person},?,?,?,?,? WHERE ? IS NULL OR EXISTS (${valid}) ON CONFLICT(request_id) DO NOTHING`,
      key,
      memberRef,
      eventId,
      cents,
      comments,
      body.requestId,
      eventId,
      eventId,
      today,
    )
  } else if (kind === 'volunteers') {
    const ids = await volunteerGroups(db, body, eventId)
    const group = `SELECT id FROM event_volunteer_groups WHERE id=? AND is_open=1 AND event_id IN (${valid})`
    await signupBatch(db, [
      ...contactQueries,
      ...ids.map((id) => query(db,
        `INSERT INTO volunteers(user_id,member_id,event_volunteer_group_id,comments)
         VALUES (${person},?,(${group}),?)`,
        key, memberRef, id, eventId, today, comments,
      )),
    ])
    return
  } else {
    const count = numberOf(body.attendees, 100)
    requireThat([true, false, null, undefined].includes(body.bringing))
    insert = query(
      db,
      `INSERT INTO event_rsvps(user_id,member_id,event_id,attendee_count,bringing_bathukamma,comments)
      VALUES (${person},?,(${valid}),?,CASE WHEN (SELECT asks_bathukamma FROM events WHERE id=?)
      THEN ? END,?)`,
      key,
      memberRef,
      eventId,
      today,
      count,
      eventId,
      Number(body.bringing === true),
      comments,
    )
  }
  await signupBatch(db, [...contactQueries, insert])
}
