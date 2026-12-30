import { stLouisDate } from '../src/content/events.js'
import { lookupDetail } from '../src/content/memberLookup.js'
import { duesCents, genders, householdLimit, maxAge, plans } from '../src/content/membership.js'
import { digest, field, hex, query, requireThat } from './common.js'

// The GET button sends the private ID in a POST body, never in a URL.
// Use a random verifier independent of the printable membership reference.
const newCode = () => hex(crypto.getRandomValues(new Uint8Array(16)))
const invalid =
  'We couldn’t match those details to one member. Try your Member ID or enter the form manually.'

const eligible = `(
      EXISTS(SELECT 1 FROM memberships WHERE user_id=u.id AND status='approved')
      OR EXISTS(SELECT 1 FROM user_roles r JOIN roles ON roles.id=r.role_id WHERE r.user_id=u.id AND roles.name='Member')
    )`

export const normalizedName = (name) => name.trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase()

// A manual match is an internal attribution only. It never returns contact
// details, starts an autofill session, or requires a private lookup code.
export async function matchMember(db, first, last, email, phone, guestKey, selectedRef) {
  const { results } = await query(
    db,
    `SELECT u.id AS userId,u.first_name,u.last_name,u.email,u.phone,u.guest_key,
      CASE WHEN ${eligible} THEN c.member_ref END AS memberRef
    FROM users u JOIN member_cards c ON c.user_id=u.id
    WHERE u.email=? OR u.guest_key=?`,
    email,
    guestKey,
  ).all()
  const digits = lookupDetail(phone).value
  const matches = results.filter(
    (row) =>
      row.memberRef &&
      row.email?.toLowerCase() === email &&
      normalizedName(row.first_name) === normalizedName(first) &&
      normalizedName(row.last_name) === normalizedName(last) &&
      lookupDetail(row.phone || '')?.value === digits,
  )
  // Only the admin editor can select a card, and all four fields must still match it.
  const match = selectedRef ? matches.find((row) => row.memberRef === selectedRef)
    : matches.length === 1 ? matches[0] : null
  if (match) return { userId: match.userId, memberRef: match.memberRef }

  // A previous application can own the usual guest key even when the match is
  // ambiguous or the application was declined. Keep that guest separate.
  return { guestKey: results.some((row) => row.guest_key === guestKey) ? 'guest:' + guestKey : guestKey }
}

// A single detail only searches the member bound to this browser session.
// On a new browser require two different matching details or the full private code.
export async function lookup(db, memberId, kind, memberContact, session) {
  const first = lookupDetail(field(memberId, 'member details', 254))
  requireThat(first, invalid, 404)
  const filters = ['c.lookup_hash IS NOT NULL']
  const args = []
  let usedSession = false
  if (first.type === 'code') {
    const [ref, secret] = first.value.split('.')
    filters.push('c.member_ref=? AND c.lookup_hash=?')
    args.push(ref.toUpperCase(), await digest(secret.toLowerCase()))
  } else {
    requireThat(['volunteers', 'rsvps', 'pledges'].includes(kind), invalid, 404)
    const details = [first]
    if (memberContact) {
      const second = lookupDetail(field(memberContact, 'second detail', 254))
      requireThat(second && second.type !== 'code' && second.type !== first.type, invalid, 404)
      details.push(second)
    } else {
      requireThat(session, invalid, 404)
      filters.push(`c.user_id=(SELECT user_id FROM member_autofill_sessions
        WHERE token_hash=? AND expires_at>unixepoch())`)
      args.push(session)
      usedSession = true
    }
    for (const { type, value } of details) {
      if (type === 'phone' && value.length === 10) {
        filters.push('u.phone IN (?,?)')
        args.push(value, '1' + value)
      } else {
        filters.push({ id: 'c.member_ref=?', email: 'u.email=?', phone: 'u.phone=?' }[type])
        args.push(value)
      }
    }
  }

  const { results } = await query(
    db,
    `SELECT u.id AS userId,c.member_ref AS memberRef,c.lookup_hash AS cardHash,u.first_name AS firstName,u.last_name AS lastName,
    u.email,u.phone,a.street1,a.street2,a.city,a.county,a.state,a.zip,a.country
    FROM member_cards c JOIN users u ON c.user_id=u.id
    LEFT JOIN addresses a ON a.id=c.autofill_address_id
    WHERE ${filters.join(' AND ')} AND ${eligible} LIMIT 2`,
    ...args,
  ).all()
  // Shared family details must never select an arbitrary member.
  requireThat(results.length === 1, invalid, 404)
  const { userId, memberRef, cardHash, firstName, lastName, email, phone, ...address } = results[0]
  return {
    userId,
    memberRef,
    cardHash,
    usedSession,
    contact: {
      firstName,
      lastName,
      email,
      phone,
      ...(kind === 'memberships' && address.street1 ? { address } : {}),
    },
  }
}

export async function reissue(db, membershipId) {
  const secret = newCode()
  const card = await query(
    db,
    `UPDATE member_cards SET lookup_hash=?,
    autofill_address_id=(SELECT address_id FROM users WHERE id=member_cards.user_id)
    WHERE user_id=(SELECT user_id FROM memberships WHERE id=? AND status='approved')
    RETURNING member_ref`,
    await digest(secret),
    membershipId,
  ).first()
  requireThat(card, 'Only an approved registration can have its code replaced.', 409)
  return { memberId: card.member_ref + '.' + secret }
}

function addressFields(input) {
  if (input == null) return null
  requireThat(typeof input === 'object' && !Array.isArray(input), 'Check your mailing address.')
  const street1 = field(input.street1, 'street address', 150, false)
  const street2 = field(input.street2, 'address line 2', 150, false)
  const city = field(input.city, 'city', 80, false)
  const county = field(input.county, 'county', 80, false)
  const state = field(input.state, 'state or province', 80, false)
  const zip = field(input.zip, 'ZIP or postal code', 20, false)
  const country = field(input.country, 'country', 80, false) || 'US'
  if (!street1 && !street2 && !city && !county && !state && !zip) return null
  requireThat(
    street1 && city && state && zip,
    'Enter street, city, state and ZIP, or leave the address blank.',
  )
  return [street1, street2, city, county, state, zip, country]
}

function demographics(person) {
  const { age, gender } = person
  requireThat(
    (typeof age === 'number' || (typeof age === 'string' && /^\d{1,3}$/.test(age))) &&
      Number.isInteger(Number(age)) &&
      Number(age) >= 0 &&
      Number(age) <= maxAge,
    `Enter an age in whole years from 0 to ${maxAge}.`,
  )
  requireThat(genders.includes(gender), 'Select a gender for each person.')
  return { age: Number(age), gender }
}

function familyMembers({ plan, familyMembers = [] }) {
  requireThat(typeof plan === 'string' && Object.hasOwn(plans, plan), 'Choose an annual membership plan.')
  requireThat(
    Array.isArray(familyMembers) && familyMembers.length < householdLimit,
    `Include no more than ${householdLimit} people, counting yourself.`,
  )
  requireThat(plan === 'family_annual' || !familyMembers.length, 'Additional members require Family Annual.')
  return familyMembers.map((relative) => {
    requireThat(
      relative && typeof relative === 'object' && !Array.isArray(relative),
      'Check family member details.',
    )
    return {
      firstName: field(relative.firstName, 'family member first name', 60),
      lastName: field(relative.lastName, 'family member last name', 60),
      ...demographics(relative),
    }
  })
}

// A renewal is a new application for the same verified contact, never an
// edit to a previous term. The annual unique index also protects concurrent submissions.
export async function renew(db, id, body) {
  const source = await query(
    db,
    `SELECT m.user_id, m.membership_year, u.email
     FROM memberships m JOIN users u ON u.id=m.user_id
     WHERE m.id=? AND m.status='approved' AND m.membership_type<>'life'`,
    id,
  ).first()
  requireThat(source, 'Choose an approved annual membership to renew.', 409)
  requireThat(source.email, 'This member needs an email address before renewal.', 409)
  requireThat(Number(body.year) > source.membership_year, 'Choose a later membership year.', 409)
  const comments = field(body.comments, 'comments', 600, false)
  // Keep the existing contact and mailing address. Never reuse a payment reference.
  return apply(db, { ...body, address: null }, '?', source.user_id, [], stLouisDate(), comments, true)
}

export async function apply(db, body, person, key, contactQueries, today, comments, linkedMember) {
  const family = familyMembers(body)
  const { age, gender } = demographics(body)
  const currentYear = Number(today.slice(0, 4))
  const year = body.year === undefined ? currentYear : body.year
  requireThat(
    ['number', 'string'].includes(typeof year) &&
      [String(currentYear), String(currentYear + 1)].includes(String(year)),
    'Choose the current or next membership year. Refresh the form and try again.',
    409,
  )
  const { paymentMethod = 'zelle' } = body
  requireThat(paymentMethod === 'cash' || paymentMethod === 'zelle', 'Choose Zelle or cash at event.')
  const cash = paymentMethod === 'cash'
  const transactionId = field(body.transactionId, 'payment transaction ID', 128, !cash) || null
  const cashEvent = field(body.cashEvent, 'event name', 120, false) || null
  requireThat(cash ? !transactionId : !cashEvent, 'Check the details for the selected payment method.')
  requireThat(!/[\x00-\x1f\x7f]/.test(transactionId || cashEvent || ''), 'Check your payment details.')
  const address = addressFields(body.address)
  const ref = address ? crypto.randomUUID() : null
  const addressId = '(SELECT id FROM addresses WHERE registration_ref=?)'
  try {
    const results = await db.batch([
      ...contactQueries,
      ...(address
        ? [
            query(
              db,
              `INSERT INTO addresses
        (street1,street2,city,county,state,zip,country,registration_ref) VALUES (?,?,?,?,?,?,?,?)`,
              ...address,
              ref,
            ),
          ]
        : []),
      query(
        db,
        `INSERT INTO memberships(id,user_id,membership_type,membership_year,comments,submitted_at,
          payment_method,cash_event,payment_transaction_id,address_id,linked_member,applicant_age,applicant_gender,amount_due_cents)
          VALUES (
            (SELECT max(highest,coalesce((SELECT max(id) FROM memberships),0))+1 FROM retired_numbers WHERE kind='memberships'),
            ${person},?,?,?,unixepoch(),?,?,?,${addressId},?,?,?,?) RETURNING id`,
        key,
        body.plan,
        Number(year),
        comments,
        paymentMethod,
        cashEvent,
        transactionId,
        ref,
        Number(linkedMember),
        age,
        gender,
        duesCents[body.plan],
      ),
      ...family.map((relative, i) =>
        query(
          db,
          `INSERT INTO membership_family_members(membership_id,position,first_name,last_name,age,gender)
          VALUES ((SELECT id FROM memberships WHERE user_id=${person} AND membership_year=?
            AND membership_type=? AND status='pending'),?,?,?,?,?)`,
          key,
          Number(year),
          body.plan,
          i + 2,
          relative.firstName,
          relative.lastName,
          relative.age,
          relative.gender,
        ),
      ),
    ])
    const membershipId = results[contactQueries.length + (address ? 1 : 0)].results[0].id
    return { membershipId, year: Number(year), people: 1 + family.length }
  } catch (e) {
    if (e.message.includes('Duplicate membership contact'))
      requireThat(false,
        'An application or membership already uses this email, phone number or full name. To renew, use your personal renewal link or contact TAGS.',
        409,
      )
    if (/UNIQUE constraint failed: memberships\./i.test(e.message)) {
      requireThat(
        false,
        'This membership or payment reference is already on file. Contact TAGS if you need help.',
        409,
      )
    }
    throw e
  }
}
