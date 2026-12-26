import { useState, useEffect, useRef } from 'react'
import { ArrowRight, Check, CalendarDays } from 'lucide-react'
import { Dialog } from './Dialogs'
import { api, plans } from '../api'
import { eventDateLabel, stLouisDate, upcomingEvents } from '../content/events'

const forms = {
  memberships: [
    'Join TAGS',
    'Submit application',
    'Application received',
    'A TAGS administrator will review your application. We’ll contact you about membership and dues.',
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
  const [requestId] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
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
    if (busy) return
    const data = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setError('')
    try {
      await api(kind, 'POST', { ...data, requestId, bringing: data.bringing === 'on' })
      setDone(true)
    } catch (err) {
      setError(err.message)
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
          <p>{message}</p>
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
              {member && (
                <>
                  <p className="wide">
                    Apply for a {stLouisDate().slice(0, 4)} family membership or join for life. TAGS will
                    review your application and confirm dues separately.
                  </p>
                  <label className="wide">
                    Membership type
                    <select name="plan" required>
                      {Object.entries(plans).map(([value, text]) => (
                        <option key={value} value={value}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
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
              <label>
                First name
                <input name="firstName" autoComplete="given-name" required maxLength={60} />
              </label>
              <label>
                Last name
                <input name="lastName" autoComplete="family-name" required maxLength={60} />
              </label>
              <label>
                Email
                <input name="email" type="email" autoComplete="email" required maxLength={254} />
              </label>
              <label>
                Phone
                <input name="phone" type="tel" autoComplete="tel" required maxLength={25} />
              </label>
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
              <button disabled={busy} className="wide button button-green">
                {busy ? 'Submitting…' : cta} <ArrowRight size={18} />
              </button>
            </form>
          )}
        </>
      )}
    </Dialog>
  )
}
