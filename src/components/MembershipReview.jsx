import { Fragment, useState } from 'react'
import { Check, ChevronDown, ChevronRight } from 'lucide-react'
import { DeleteMembership } from './PermanentDelete'
import { PaymentMethod } from './Membership'
import { planNames } from '../content/directory'
import {
  approvalReason,
  declineReasonLimit,
  formatDues,
  receiptTime,
  validDeclineReason,
} from '../content/membership'

const emailLabels = {
  receipt: 'Application receipt',
  review: 'TAGS alert',
}

export function DecisionForm({ member, status, busy, save, cancel }) {
  const declining = status === 'cancelled'
  const [method, setMethod] = useState('zelle')
  const cash = (member.paymentMethod ?? method) === 'cash'
  const [reason, setReason] = useState('')
  const disabled = busy || (declining && !validDeclineReason(reason))
  function submit(event) {
    event.preventDefault()
    if (disabled) return
    save(
      'memberships/' + member.id,
      'PATCH',
      declining ? { status, declineReason: reason.trim() } : { status, cashReceived: cash },
      declining ? 'Application declined. Both email notices were queued.' : 'Application approved.',
      cancel,
    )
  }
  return (
    <form
      className="tags-form decision-form"
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy) cancel()
      }}
    >
      {declining ? (
        <>
          <label className="wide">
            Decline reason (required)
            <textarea
              autoFocus
              required
              name="declineReason"
              aria-describedby="decline-help"
              rows={3}
              maxLength={declineReasonLimit}
              value={reason}
              disabled={busy}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <p className="wide" id="decline-help">
            {member.firstName} {member.lastName} and TAGS will receive this reason by email. Leave out private
            notes and payment details.
          </p>
        </>
      ) : (
        <>
          {!member.paymentMethod && <PaymentMethod value={method} onChange={setMethod} />}
          <p className="wide">
            Approval reason · <strong>{approvalReason}</strong>
          </p>
          <p className="wide">
            Confirm that TAGS received{' '}
            {member.amountDueCents != null ? formatDues(member.amountDueCents) : 'the membership fee'}
            {cash ? ' in cash' : ' via Zelle'} for {member.firstName} {member.lastName}.{' '}
            {cash && 'This records you as the cash recipient and issues a payment receipt. '}
            Only the member will receive the approval email.
          </p>
        </>
      )}
      <div className="wide record-actions">
        <button
          type="button"
          autoFocus={!declining}
          className="button secondary"
          disabled={busy}
          onClick={cancel}
        >
          Cancel
        </button>
        <button className={declining ? 'button remove-confirm' : 'button button-green'} disabled={disabled}>
          {declining ? 'Confirm decline' : cash ? 'Confirm Cash Received & Approve' : 'Confirm approval'}
        </button>
      </div>
    </form>
  )
}

function WriteApplication({ save, busy }) {
  const [id, setId] = useState('')
  const [decision, setDecision] = useState('')
  return (
    <>
      <h2>Review by application number</h2>
      <p>
        You have write-only access. Verify the application number and payment with a reviewer before
        continuing. Member details stay hidden.
      </p>
      <div className="tags-form">
        <label className="wide">
          Application number
          <input
            type="number"
            min="1"
            value={id}
            disabled={busy || !!decision}
            onChange={(e) => setId(e.target.value)}
          />
        </label>
        {!decision && (
          <div className="record-actions wide">
            {['cancelled', 'approved'].map((status) => (
              <button
                key={status}
                disabled={busy || !Number.isSafeInteger(+id) || +id < 1}
                className="button secondary"
                onClick={() => setDecision(status)}
              >
                {status === 'approved' ? 'Approve' : 'Decline'}
              </button>
            ))}
          </div>
        )}
      </div>
      {decision && (
        <DecisionForm
          status={decision}
          member={{ id: +id, firstName: 'application', lastName: '#' + id }}
          busy={busy}
          save={save}
          cancel={() => setDecision('')}
        />
      )}
    </>
  )
}

export function PaymentDetails({ member }) {
  const cash = member.paymentMethod === 'cash'
  const method = cash ? 'Cash at event' : member.transactionId ? 'Zelle' : 'Not recorded'
  const status = { pending: 'Pending', cancelled: 'Declined', approved: 'Verified' }[member.status]
  return (
    <>
      <p><b>Payment method</b> · {method}</p>
      {member.cashEvent && <p>Event · {member.cashEvent}</p>}
      {member.amountDueCents != null && (
        <p>{member.status === 'pending' ? 'Amount due' : 'Membership fee'} · {formatDues(member.amountDueCents)}</p>
      )}
      <p>Payment status · {member.cashStatus === 'settled' ? 'Paid' : member.cashStatus || status}</p>
      {!cash && <p>Payment transaction ID · {member.transactionId || 'Not provided on original application'}</p>}
      {member.cashReceipt && (
        <>
          <p>Cash receipt · <strong>{member.cashReceipt}</strong></p>
          <p>Amount received · {formatDues(member.cashAmountCents)}</p>
          <p>Received by · {member.receivedBy}</p>
          <p>Received on · {receiptTime(member.reviewedAt)}</p>
        </>
      )}
    </>
  )
}

const decisions = { approved: 'Approved', pending: 'Pending review', cancelled: 'Declined' }

export function MemberDetails({ member: m, write, busy, save, emailConfigured, requestDelete }) {
  return (
    <div className="member-facts">
      <div>
        <h3>Contact &amp; family</h3>
        {m.email && <a href={'mailto:' + m.email}>{m.email}</a>}
        <p>{m.phone}</p>
        {m.age != null && <p>Age {m.age} · {m.gender}</p>}
        {m.street1 && (
          <p>{[m.street1, m.street2, m.city, m.county, m.state, m.zip, m.country].filter(Boolean).join(', ')}</p>
        )}
        {m.familyMembers.length > 0 && (
          <div className="review-family">
            <b>Family members</b>
            {m.familyMembers.map((person, i) => (
              <p key={i}>{person.firstName} {person.lastName} · Age {person.age} · {person.gender}</p>
            ))}
          </div>
        )}
      </div>
      <div>
        <h3>Payment</h3>
        <PaymentDetails member={m} />
      </div>
      <div>
        <h3>Application #{m.id}</h3>
        <strong>{decisions[m.status]}{m.linkedMember ? ' · Renewal' : ''}</strong>
        {m.submittedAt && <p>Submitted {receiptTime(m.submittedAt)}</p>}
        {m.status !== 'pending' && <p>{decisions[m.status]} by · {m.reviewedBy || 'Not recorded'}</p>}
        {m.reviewedAt && <p>Reviewed {receiptTime(m.reviewedAt)}</p>}
        {m.approvalReason && <p>Approval reason · {m.approvalReason}</p>}
        {m.declineReason && <p className="decline-note">Decline reason · {m.declineReason}</p>}
        {m.comments && <p>Comments · {m.comments}</p>}
        {m.status === 'pending' && Object.entries(m.emails ?? {}).map(([kind, state]) => (
          <p key={kind}>{emailLabels[kind]} · {state === 'accepted' ? 'Accepted by email provider' : state}</p>
        ))}
        {write && emailConfigured && Object.values(m.emails ?? {}).includes('queued') && (
          <button className="text-link" disabled={busy} type="button"
            onClick={() => save('memberships/' + m.id + '/emails', 'POST', {}, 'Email queue checked.')}>
            Send queued emails
          </button>
        )}
        <DeleteMembership member={m} requestDelete={requestDelete} busy={busy} />
      </div>
    </div>
  )
}

const declineDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium' })

function DeclinedApplications({ items, ...tools }) {
  const [expanded, setExpanded] = useState(null)
  if (!items.length) return null
  const recent = [...items].sort((a, b) => b.reviewedAt - a.reviewedAt || b.id - a.id)
  return (
    <section className="declined-applications">
      <h3 id="declined-title">Declined applications <span className="trustee-count">{items.length}</span></h3>
      <table className="member-table" aria-labelledby="declined-title">
        <thead>
          <tr>
            <th scope="col">First Name</th>
            <th scope="col">Last Name</th>
            <th scope="col">Membership type</th>
            <th scope="col">Membership year</th>
            <th scope="col">Declined by</th>
            <th scope="col">Declined on</th>
            <th scope="col">Decline reason</th>
          </tr>
        </thead>
        <tbody>
          {recent.map((m) => {
            const open = expanded === m.id
            return (
              <Fragment key={m.id}>
                <tr className={'member-row' + (open ? ' expanded' : '')}
                  onClick={() => setExpanded(open ? null : m.id)}>
                  <td data-label="First Name">
                    <button type="button" aria-expanded={open} aria-controls={open ? 'declined-' + m.id : undefined}
                      aria-label={`${open ? 'Hide' : 'Show'} details for ${m.firstName} ${m.lastName}, ${m.year}`}>
                      {open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                      {m.firstName}
                    </button>
                  </td>
                  <td data-label="Last Name">{m.lastName}</td>
                  <td data-label="Membership type">{planNames[m.plan]}</td>
                  <td data-label="Membership year">{m.year}</td>
                  <td data-label="Declined by">{m.reviewedBy || 'Not recorded'}</td>
                  <td data-label="Declined on">{m.reviewedAt ? declineDate.format(m.reviewedAt * 1000) : '—'}</td>
                  <td data-label="Decline reason">{m.declineReason || '—'}</td>
                </tr>
                {open && (
                  <tr className="member-expansion" id={'declined-' + m.id}>
                    <td colSpan={7}><MemberDetails member={m} {...tools} /></td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

export function MembershipReview({ items, declined = [], ...tools }) {
  const { save, busy, write, emailConfigured } = tools
  const [decision, setDecision] = useState(null)
  if (!items) return <WriteApplication busy={busy} save={save} />
  return (
    <>
      <h2>Membership approvals <span className="trustee-count">{items.length}</span></h2>
      <p>{write ? 'Verify payment before approving an application.' : 'Read-only access to applications.'}</p>
      {!emailConfigured && (
        <p className="problem">
          Membership emails are paused.{' '}
          {['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) ? (
            <>Run <code>npm run email:local</code> in TAGS-ORG and restart the preview.</>
          ) : 'Configure the Resend secret for this Worker.'}
        </p>
      )}
      {!items.length && <p className="quiet">No applications are waiting for review.</p>}
      {items.map((m) => (
        <article className="record approval-record" key={m.id}>
          <div>
            <strong>{m.firstName} {m.lastName}</strong>
            <p>{planNames[m.plan]} · {m.year}</p>
          </div>
          {write && decision?.id !== m.id && (
            <div className="record-actions">
              <button className="button secondary" disabled={busy}
                onClick={() => setDecision({ id: m.id, status: 'cancelled' })}>Decline</button>
              <button className="button button-green" disabled={busy}
                onClick={() => setDecision({ id: m.id, status: 'approved' })}>
                <Check size={16} /> Approve
              </button>
            </div>
          )}
          <MemberDetails member={m} {...tools} />
          {write && decision?.id === m.id && (
            <DecisionForm status={decision.status} member={m} busy={busy} save={save} cancel={() => setDecision(null)} />
          )}
        </article>
      ))}
      <DeclinedApplications items={declined} {...tools} />
    </>
  )
}
