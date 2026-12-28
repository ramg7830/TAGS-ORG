import { organization } from '../src/content/organization.js'
import { formatDues, plans, receiptTime } from '../src/content/membership.js'
import { emailOf, query } from './common.js'

const sender = 'TAGS Membership <membership@telanganastl.org>'
export const retryWindow = 23 * 3600

function message(row) {
  const plan = plans[row.plan] || 'Life membership'
  const cash = row.payment_method === 'cash'
  const membership = `${row.year} ${plan}`
  const reference = row.kind === 'confirmation' && row.member_ref ? `\nMember ID: ${row.member_ref}` : ''
  const approval = row.approval_reason ? `\nApproval reason: ${row.approval_reason}` : ''
  const contact = organization.email
  const signature = `\n\n${organization.name}\n${contact}`
  const base = { from: sender, reply_to: contact }
  if (row.kind === 'review') {
    return {
      ...base,
      to: [contact],
      subject: `New TAGS membership application for ${row.year}`,
      text: `A new ${membership} application was submitted.\n\nSign in and open Membership approvals to review the application and verify the ${cash ? 'cash' : 'Zelle'} payment.\nhttps://telanganastl.org/#admin/approvals`,
    }
  }
  if (row.kind === 'decline_alert') {
    const reviewed = receiptTime(row.created_at)
    const name = row.member_name.replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim()
    return {
      ...base,
      to: [contact],
      subject: `TAGS membership declined for ${row.year}`,
      text: [
        `Declined by ${row.reviewer_name} (${row.reviewer_email})`,
        `Declined on ${reviewed}`,
        '',
        `Member: ${name}`,
        `Membership: ${membership}`,
        '',
        'Reason shared with the applicant',
        row.decline_reason,
      ].join('\n'),
    }
  }
  const to = [emailOf(row.email)]
  if (row.kind === 'decline') {
    return {
      ...base,
      to,
      subject: `Your ${row.year} TAGS membership application was declined`,
      text: [
        `Thank you for applying for a ${membership} membership. We’re sorry that we had to decline your application.`,
        row.decline_reason,
        `If you have questions or would like us to review your application again, reply to this email or contact ${contact}.`,
        organization.name,
      ].join('\n\n'),
    }
  }
  if (row.kind === 'confirmation') {
    const receipt = cash
      ? `\n\nCash receipt: ${row.cash_receipt}\nAmount received: ${formatDues(row.cash_amount)} USD\nReceived on: ${receiptTime(row.reviewed_at)}`
      : ''
    return {
      ...base,
      to,
      subject: `Your ${row.year} TAGS membership is confirmed${cash ? ' · Cash receipt' : ''}`,
      text: `Welcome to TAGS!\n\nYour ${membership} membership has been approved.${reference}${approval}${receipt}\n\nUse your Member ID when signing up for events, volunteering or making a contribution. We look forward to seeing you!\n\nhttps://telanganastl.org/${signature}`,
    }
  }
  const nextStep = cash
    ? `If you haven’t paid yet, give ${formatDues(row.amount_due_cents)} to a TAGS representative at the event. We’ll send your cash receipt and membership confirmation after verification.`
    : 'TAGS reviews your application and payment reference before sending a separate membership confirmation.'
  return {
    ...base,
    to,
    subject: `We received your ${row.year} TAGS membership application`,
    text: `Thank you for applying to join TAGS!\n\nMembership: ${membership}\n\nThis email acknowledges your application. ${nextStep}\n\nIf you didn’t submit this application, please reply to this email.${signature}`,
  }
}

async function send(env, row) {
  // A short lease keeps the scheduled retry and the original request from sending together.
  const lease = await query(
    env.DB,
    `UPDATE membership_emails
      SET next_attempt_at=unixepoch()+120, attempts=attempts+1
      WHERE id=? AND send_key=? AND accepted_at IS NULL AND next_attempt_at<=unixepoch() AND created_at>unixepoch()-?
      RETURNING attempts`,
    row.id,
    row.send_key,
    retryWindow,
  ).first()
  if (!lease) return
  let providerId
  let retry = false
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'tags-membership/' + row.send_key,
      },
      body: JSON.stringify(message(row)),
      signal: AbortSignal.timeout(5000),
    })
    if (response.ok) {
      const { id } = await response.json()
      if (typeof id === 'string' && id) providerId = id
      else retry = true
    } else {
      retry = [401, 403, 408, 409, 429].includes(response.status) || response.status >= 500
      console.warn('Membership email rejected', row.kind, response.status)
    }
  } catch {
    retry = true
    console.warn('Membership email request failed', row.kind)
  }

  const delay = retry ? Math.min(3600, 300 * 2 ** (lease.attempts - 1)) : null
  await query(
    env.DB,
    `UPDATE membership_emails SET provider_id=?,
    accepted_at=CASE WHEN ? IS NOT NULL THEN unixepoch() END, next_attempt_at=unixepoch()+?
    WHERE id=? AND send_key=? AND attempts=?`,
    providerId ?? null,
    providerId ?? null,
    delay,
    row.id,
    row.send_key,
    lease.attempts,
  ).run()
}

export async function deliverMembershipEmails(env, membershipId) {
  if (!env.RESEND_API_KEY) return
  const db = env.DB
  // Stop before Resend's 24-hour idempotency window closes, even after an outage.
  if (!membershipId) {
    await query(
      db,
      `UPDATE membership_emails SET next_attempt_at=NULL
      WHERE next_attempt_at<=unixepoch() AND created_at<=unixepoch()-?`,
      retryWindow,
    ).run()
  }
  const { results } = await query(
    db,
    `SELECT q.id,q.kind,q.send_key,q.created_at,q.approver_name AS reviewer_name,
    q.approver_email AS reviewer_email,m.approval_reason,m.decline_reason,
    u.first_name || ' ' || u.last_name AS member_name,m.membership_type AS plan,
    m.membership_year AS year,u.email,c.member_ref,m.payment_method,m.amount_due_cents,m.reviewed_at,
    p.transaction_id AS cash_receipt,p.amount_cents AS cash_amount
    FROM membership_emails q JOIN memberships m ON m.id=q.membership_id
    JOIN users u ON u.id=m.user_id LEFT JOIN member_cards c ON c.user_id=u.id
    LEFT JOIN membership_payments p ON p.membership_id=m.id AND p.payment_type='cash' AND p.received_by IS NOT NULL
    WHERE q.kind<>'approval' AND q.next_attempt_at<=unixepoch() ${membershipId ? 'AND q.membership_id=?' : ''}
    ORDER BY q.next_attempt_at,q.id LIMIT 5`,
    ...(membershipId ? [membershipId] : []),
  ).all()
  for (const row of results) await send(env, row)
}
