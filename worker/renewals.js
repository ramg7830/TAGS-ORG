import { stLouisDate } from '../src/content/events.js'
import { lookupDetail } from '../src/content/memberLookup.js'
import { hex, query, requireThat } from './common.js'
import { renew } from './members.js'

// Only the latest annual term can prompt a renewal. Recheck on send in case
// the member applied or renewed after the administrator opened the directory.
export const reminderEligible = `m.status='approved' AND m.membership_type<>'life'
  AND c.lookup_hash IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM memberships newer
    WHERE newer.user_id=m.user_id AND newer.status<>'cancelled'
    AND (newer.membership_type='life' OR newer.membership_year>m.membership_year))`

const source = `SELECT m.id,m.membership_year,m.membership_type AS plan,
    u.first_name AS firstName,u.last_name AS lastName,u.email,u.phone,c.member_ref,c.lookup_hash
  FROM memberships m JOIN users u ON u.id=m.user_id JOIN member_cards c ON c.user_id=u.id
  WHERE ${reminderEligible}`

function openYear(year, today) {
  const current = Number(today.slice(0, 4))
  return year === current || year === current + 1
}

// Rotating the card version revokes outstanding invitations. The link grants
// no general autofill session and cannot be used for a different year.
async function invitation(env, member, year, issued) {
  const key = await crypto.subtle.importKey('raw', new Uint8Array(member.lookup_hash),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  const data = new TextEncoder().encode(JSON.stringify([
    'tags-renewal-v1', env.LOCAL_LOGIN === '1', member.id, member.member_ref, member.email, year, issued,
  ]))
  return { key, data }
}

export async function createRenewalInvite(env, id, year, expectedEmail) {
  const today = stLouisDate()
  const member = await query(env.DB, source + ' AND m.id=?', id).first()
  requireThat(member?.email && member.email === expectedEmail && openYear(year, today) && year > member.membership_year,
    'Check the member’s email and renewal year. Refresh Members before sending a reminder.', 409)
  const { key, data } = await invitation(env, member, year, today)
  const signature = hex(await crypto.subtle.sign('HMAC', key, data))
  return { email: member.email, invite: today + '.' + signature }
}

export async function publicRenewal(env, body, lookupOnly) {
  const { memberId, year, invite } = body
  const ref = typeof memberId === 'string' && lookupDetail(memberId)
  const match = typeof invite === 'string' && /^(\d{4}-\d{2}-\d{2})\.([a-f0-9]{64})$/.exec(invite)
  const today = stLouisDate()
  const age = match && (Date.parse(today) - Date.parse(match[1])) / 86400000
  const invalid = 'Check your Member ID and use your latest renewal email. If you already applied, contact TAGS for help.'
  requireThat(ref?.type === 'id' && match && age >= 0 && age < 14 && openYear(year, today), invalid, 404)
  const member = await query(env.DB, source + ' AND c.member_ref=?', ref.value).first()
  requireThat(member && year > member.membership_year, invalid, 404)
  const { key, data } = await invitation(env, member, year, match[1])
  const signature = Uint8Array.from(match[2].match(/../g), (byte) => parseInt(byte, 16))
  requireThat(await crypto.subtle.verify('HMAC', key, signature, data), invalid, 404)
  if (lookupOnly) {
    const { firstName, lastName, email, phone, plan } = member
    return { firstName, lastName, email, phone, plan, year }
  }
  return renew(env.DB, member.id, body)
}
