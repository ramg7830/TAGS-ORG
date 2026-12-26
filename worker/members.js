import { duesCents, genders, householdLimit, maxAge, plans } from '../src/content/membership.js'
import { digest, field, hex, query, requireThat } from './common.js'

// The GET button sends the private ID in a POST body, never in a URL.
// Use a random verifier independent of the printable membership reference.
const newCode = () => hex(crypto.getRandomValues(new Uint8Array(16)))
const invalid =
  'Check your Member ID and registered email or phone, or clear the ID to enter details manually.'

function matchesContact(value, person) {
  const contact = field(value, 'registered email or phone', 254, false)
  if (contact.includes('@')) return contact.toLowerCase() === person.email?.trim().toLowerCase()
  if (!/^[\d\s()+.-]+$/.test(contact)) return false
  const phone = (number) => (number || '').replace(/[\s()+.-]/g, '').replace(/^1(?=\d{10}$)/, '')
  const digits = phone(contact)
  return /^\d{7,15}$/.test(digits) && digits === phone(person.phone)
}

export async function lookup(db, memberId, kind, memberContact) {
  const match = /^(TAGS-[a-f0-9]{10})(?:\.([a-f0-9]{32}))?$/i.exec(field(memberId, 'Member ID', 80))
  requireThat(match, invalid, 404)
  const code = match[2]
  // Short IDs can link public event and pledge forms only. They never authorize
  // a membership renewal, address lookup, or a fallback for an invalid long code.
  if (!code) requireThat(['volunteers', 'rsvps', 'pledges'].includes(kind) && memberContact, invalid, 404)
  const person = await query(
    db,
    `SELECT u.id AS userId,u.first_name AS firstName,u.last_name AS lastName,
    u.email,u.phone,a.street1,a.street2,a.city,a.county,a.state,a.zip,a.country
    FROM member_cards c JOIN users u ON c.user_id=u.id
    LEFT JOIN addresses a ON a.id=c.autofill_address_id
    WHERE c.member_ref=? AND ${code ? 'c.lookup_hash=?' : 'c.lookup_hash IS NOT NULL'} AND (
      EXISTS(SELECT 1 FROM memberships WHERE user_id=u.id AND status IN ('pending','approved'))
      OR EXISTS(SELECT 1 FROM user_roles r JOIN roles ON roles.id=r.role_id WHERE r.user_id=u.id AND roles.name='Member')
    )`,
    match[1].toUpperCase(),
    ...(code ? [await digest(code.toLowerCase())] : []),
  ).first()
  requireThat(person && (code || matchesContact(memberContact, person)), invalid, 404)
  const { userId, firstName, lastName, email, phone, ...address } = person
  return {
    userId,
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

export async function apply(db, body, person, key, contactQueries, today, comments) {
  const family = familyMembers(body)
  const { age, gender } = demographics(body)
  const year = Number(today.slice(0, 4))
  requireThat(
    body.year === undefined || String(body.year) === String(year),
    'The registration year has changed. Reopen the form and try again.',
    409,
  )
  const transactionId = field(body.transactionId, 'payment transaction ID', 128)
  requireThat(!/[\x00-\x1f\x7f]/.test(transactionId), 'Check payment transaction ID.')
  const address = addressFields(body.address)
  const ref = address ? crypto.randomUUID() : null
  const addressId = '(SELECT id FROM addresses WHERE registration_ref=?)'
  const secret = newCode()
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
        `INSERT INTO memberships(user_id,membership_type,membership_year,comments,submitted_at,
          payment_transaction_id,address_id,linked_member,applicant_age,applicant_gender,amount_due_cents)
          VALUES (${person},?,?,?,unixepoch(),?,${addressId},?,?,?,?)`,
        key,
        body.plan,
        year,
        comments,
        transactionId,
        ref,
        Number(!!body.memberId?.trim()),
        age,
        gender,
        duesCents[body.plan],
      ),
      ...family.map((relative, i) =>
        query(
          db,
          `INSERT INTO membership_family_members(membership_id,position,first_name,last_name,age,gender)
          VALUES ((SELECT id FROM memberships WHERE payment_transaction_id=? AND status<>'cancelled'),?,?,?,?,?)`,
          transactionId,
          i + 2,
          relative.firstName,
          relative.lastName,
          relative.age,
          relative.gender,
        ),
      ),
      query(
        db,
        `INSERT INTO member_cards(user_id,lookup_hash,autofill_address_id)
        VALUES (${person},?,${addressId}) ON CONFLICT(user_id) DO NOTHING RETURNING member_ref`,
        key,
        await digest(secret),
        ref,
      ),
    ])
    const issued = results.at(-1).results[0]
    const receipt = { year, people: 1 + family.length }
    if (issued) receipt.memberId = issued.member_ref + '.' + secret
    return receipt
  } catch (e) {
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
