import { useState, useEffect, useRef } from 'react'
import { ArrowRight, Check, CalendarDays } from 'lucide-react'
import { Address, addressFields, ForgetAutofill, MemberLookup, MemberReceipt } from './MemberId'
import { Dialog } from './Dialogs'
import { api, pledgeRequestId } from '../api'
import { duesCents, formatDues, plans, zelleRecipient } from '../content/membership'
import { AgeGender, collectFamily, FamilyMembers, MembershipPlan } from './Membership'
import { eventDateLabel, upcomingEvents } from '../content/events'

const forms = {
  memberships: [
    'Join TAGS',
    'Submit application',
    'Application received',
    'A TAGS administrator will review your application and verify your payment reference.',
  ],
  rsvps: [
    'Event RSVP',
    'Send RSVP',
    'Thank you for your RSVP',
    'We look forward to seeing you. Please contact TAGS if your plans change.',
  ],
  volunteers: [
    'Volunteer with TAGS',
    'Sign up to volunteer',
    'Thank you for volunteering',
    'The organizing team can now contact you about your group.',
  ],
  pledges: [
    'Make a contribution',
    'Submit pledge',
    'Pledge received',
    'Thank you for supporting TAGS. We’ll follow up about payment. No money has been collected.',
  ],
}

export default function Registration({ kind, selected, events, onDismiss, email }) {
  const receipt = useRef(null)
  const [title, cta, success, message] = forms[kind]
  const [eventId, setEventId] = useState(selected || '')
  const requestId = useRef(null)
  const [plan, setPlan] = useState('family_annual')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const [looking, setLooking] = useState(false)
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState('')
  function loadProfile(contact) {
    setProfile(contact)
    setError('')
  }
  useEffect(() => {
    if (done) receipt.current?.focus()
  }, [done])
  const volunteer = kind === 'volunteers'
  const member = kind === 'memberships'
  const pledge = kind === 'pledges'
  const choices = upcomingEvents(events).filter((e) => !volunteer || e.groups?.length)
  const current = choices.find((e) => e.id === Number(eventId))
  const available = member || pledge || choices.length > 0

  async function submit(e) {
    e.preventDefault()
    if (busy || looking) return
    const data = Object.fromEntries(new FormData(e.currentTarget))
    if (data.memberId?.trim() && !profile) {
      setError('Select GET to fill in your details, or clear the lookup and enter them manually.')
      return
    }
    if (member) {
      data.familyMembers = collectFamily(data)
      if (data.street1 !== undefined)
        data.address = Object.fromEntries(addressFields.map(([name]) => [name, data[name]]))
      for (const [name] of addressFields) delete data[name]
    }
    setBusy(true)
    setError('')
    try {
      // Retrying a pledge must reuse the same ID to prevent a duplicate.
      if (pledge) {
        requestId.current ??= pledgeRequestId()
        data.requestId = requestId.current
      }
      const receiptData = await api(kind, 'POST', { ...data, bringing: data.bringing === 'on' })
      setDone(receiptData)
    } catch (err) {
      if (profile && err.status === 404) {
        setProfile(null)
        setError('Please select GET again to confirm your details before submitting.')
      } else setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog title={title} className="registration" onDismiss={onDismiss}>
      {done ? (
        <div className="receipt" role="status">
          <Check size={48} aria-hidden="true" />
          <h2>{success}</h2>
          {member && (
            <p>
              {done.year} · {done.people} {done.people === 1 ? 'person' : 'people'}
            </p>
          )}
          <p>{message}</p>
          {member && !done.emailQueued && (
            <p className="problem">
              Email delivery is paused. Your application is saved. You don’t need to submit it again.
            </p>
          )}
          {done.emailQueued && (
            <p>
              We’ll email you an application receipt and send a confirmation once your membership is approved.
            </p>
          )}
          {done.memberId && <MemberReceipt memberId={done.memberId.split('.')[0]} />}
          {!member && profile && <ForgetAutofill />}
          <button ref={receipt} className="button button-green" onClick={onDismiss}>
            Done
          </button>
        </div>
      ) : (
        <>
          <div className="form-kicker">TAGS · Greater St. Louis</div>
          <h2>{title}</h2>
          {!available ? (
            <div className="empty-form">
              <CalendarDays aria-hidden="true" />
              <p>
                {volunteer
                  ? 'There are no open volunteer groups right now.'
                  : 'There are no upcoming events open for RSVP.'}{' '}
                Please check back or email us.
              </p>
              <a className="text-link" href={'mailto:' + email}>
                {email}
              </a>
            </div>
          ) : (
            <form className="tags-form" onSubmit={submit}>
              {!member && (
                <MemberLookup
                  kind={kind}
                  profile={profile}
                  onLoad={loadProfile}
                  busy={busy}
                  looking={looking}
                  setLooking={setLooking}
                />
              )}
              {member && <MembershipPlan plan={plan} onChange={setPlan} />}
              {!member && (
                <label className="wide">
                  {pledge ? 'Direct my pledge to' : 'Event'}
                  <select
                    name="eventId"
                    value={eventId}
                    onChange={(e) => setEventId(e.target.value)}
                    required={!pledge}
                  >
                    <option value="">{pledge ? 'TAGS general fund' : 'Choose an event'}</option>
                    {choices.map((ev) => (
                      <option value={ev.id} key={ev.id}>
                        {ev.date} · {ev.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {current && (
                <p className="wide event-choice">
                  {current.title} · {eventDateLabel(current.date)}
                  {current.venue && ' · ' + current.venue}
                </p>
              )}
              {volunteer && (
                <label className="wide">
                  Volunteer group
                  <select key={eventId} name="groupId" required disabled={!current} defaultValue="">
                    <option value="">{current ? 'Choose a group' : 'Choose an event first'}</option>
                    {current?.groups.map((g) => (
                      <option value={g.id} key={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {pledge && (
                <>
                  <label className="wide">
                    Pledge amount (USD)
                    <input
                      name="amount"
                      type="number"
                      required
                      min="0.01"
                      max="9999999.99"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="25.00"
                    />
                  </label>
                  <p className="wide">
                    This is a pledge. No payment will be taken here. Please leave bank and card details out of
                    the comments.
                  </p>
                </>
              )}
              {kind === 'rsvps' && (
                <>
                  <label className="wide">
                    Attendees, including you
                    <input name="attendees" type="number" min="1" max="100" defaultValue="1" required />
                  </label>
                  {!!current?.bathukamma && (
                    <label className="wide tick">
                      <input type="checkbox" name="bringing" /> I’m bringing a Bathukamma
                    </label>
                  )}
                </>
              )}
              <div className="contact-fields" key={profile ? 'filled' : 'manual'}>
                <label>
                  First name
                  <input
                    name="firstName"
                    readOnly={!!profile}
                    defaultValue={profile?.firstName || ''}
                    autoComplete="given-name"
                    required
                    maxLength={60}
                  />
                </label>
                <label>
                  Last name
                  <input
                    name="lastName"
                    readOnly={!!profile}
                    defaultValue={profile?.lastName || ''}
                    autoComplete="family-name"
                    required
                    maxLength={60}
                  />
                </label>
                <label>
                  Email
                  <input
                    name="email"
                    readOnly={!!profile}
                    defaultValue={profile?.email || ''}
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                  />
                </label>
                <label>
                  Phone
                  <input
                    name="phone"
                    readOnly={!!profile}
                    defaultValue={profile?.phone || ''}
                    type="tel"
                    autoComplete="tel"
                    required
                    maxLength={25}
                  />
                </label>
                {member && <AgeGender />}
                {member && <Address />}
              </div>
              {member && (
                <>
                  <FamilyMembers enabled={plan === 'family_annual'} />
                  <p
                    className="wide zelle-instructions"
                    id="zelle-instructions"
                    role="status"
                    aria-atomic="true"
                  >
                    For {plans[plan]}, send <strong>{formatDues(duesCents[plan])}</strong> via Zelle to{' '}
                    <strong>{zelleRecipient}</strong>. Enter your Zelle transaction ID below.
                  </p>
                  <label className="wide">
                    Payment transaction ID (required)
                    <input
                      name="transactionId"
                      aria-describedby="zelle-instructions"
                      autoComplete="off"
                      maxLength={128}
                      required
                      pattern=".*\S.*"
                      placeholder="Reference from your payment receipt"
                    />
                  </label>
                  <p className="wide">
                    Use the transaction ID only. Never enter a card or bank account number.{' '}
                    <a className="contact-help" href={'mailto:' + email}>
                      Contact TAGS about dues
                    </a>
                    .
                  </p>
                </>
              )}
              <label className="wide">
                Comments (optional)
                <textarea rows="2" name="comments" maxLength={600} />
              </label>
              <p className="wide">
                Your contact information is visible to TAGS administrators.{' '}
                {!pledge && !member && 'Only your first entry is saved. Email TAGS for changes.'}
              </p>
              {error && (
                <p className="wide problem" role="alert">
                  {error}
                </p>
              )}
              <button disabled={busy || looking} className="wide button button-green">
                {busy ? 'Submitting…' : cta} <ArrowRight size={18} />
              </button>
            </form>
          )}
        </>
      )}
    </Dialog>
  )
}
