import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, ArrowRight, Check, CalendarDays } from 'lucide-react'
import { Address, addressFields, ForgetAutofill, MemberLookup } from './MemberId'
import { Brand } from './Header'
import { forms } from '../content/forms'
import VolunteerGroups from './VolunteerGroups'
import { api, pledgeRequestId } from '../api'
import { AgeGender, collectFamily, FamilyMembers, MembershipPayment, MembershipPlan } from './Membership'
import { eventDateLabel, stLouisDate, upcomingEvents } from '../content/events'

const messages = {
  renewals: [
    'Submit renewal',
    'Thank you for renewing!',
    'Your renewal is pending review. We’ll email you when it’s approved. Your Member ID stays the same.',
  ],
  memberships: [
    'Submit application',
    'Thank you for applying!',
    'We’ll review your application and email you once your membership is approved.',
  ],
  rsvps: [
    'Send RSVP',
    'Thank you for your RSVP',
    'We look forward to seeing you. Please contact TAGS if your plans change.',
  ],
  volunteers: [
    'Sign up to volunteer',
    'Thank you for volunteering',
    'The organizing team can now contact you about your selected groups.',
  ],
  pledges: [
    'Submit pledge',
    'Pledge received',
    'Thank you for supporting TAGS. We’ll follow up about payment. No money has been collected.',
  ],
}

function FormPage({ organization, children }) {
  return (
    <div className="form-page">
      <header className="masthead">
        <div className="header-content">
          <Brand organization={organization} />
          <a className="form-home" href="/">
            <ArrowLeft size={18} aria-hidden="true" /> Home
          </a>
        </div>
      </header>
      <main className="registration">{children}</main>
    </div>
  )
}

function RenewalLookup({ link, email, onLoad }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const year = Number(stLouisDate().slice(0, 4))
  if (!link?.invite || ![year, year + 1].includes(link.year)) {
    return <p role="alert">Open the personal link from your renewal email or <a className="contact-help"
      href={'mailto:' + email}>request a new link from TAGS</a>.</p>
  }
  async function lookup(e) {
    e.preventDefault()
    if (loading) return
    const memberId = new FormData(e.currentTarget).get('memberId').trim()
    setLoading(true)
    setError('')
    try {
      const profile = await api('renewals/lookup', 'POST', { ...link, memberId })
      onLoad({ ...profile, memberId })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }
  return (
    <form className="tags-form" onSubmit={lookup}>
      <p className="wide event-choice">Membership year · <strong>{link.year}</strong></p>
      <label className="wide">Member ID
        <input name="memberId" autoComplete="off" placeholder="TAGS-…" required maxLength={64} readOnly={loading} />
      </label>
      <p className="wide">Use the ID from your membership approval email. <a className="contact-help"
        href={'mailto:' + email}>Need help finding it?</a></p>
      {error && <p role="alert" className="wide problem">{error}</p>}
      <button className="wide button button-green" disabled={loading}>
        {loading ? 'Loading…' : 'Load member details'} <ArrowRight size={18} />
      </button>
    </form>
  )
}

export default function Registration({ kind, selected, events, organization, loading, offline, renewalLink }) {
  const receipt = useRef(null)
  const { email } = organization
  const { title } = forms[kind]
  const [cta, success, message] = messages[kind]
  useEffect(() => {
    document.title = title + ' | TAGS St. Louis'
  }, [title])
  const renewal = kind === 'renewals'
  const member = kind === 'memberships' || renewal
  const [eventId, setEventId] = useState(member ? '' : selected || '')
  const requestId = useRef(null)
  const [plan, setPlan] = useState('family_annual')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [looking, setLooking] = useState(false)
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState('')
  function loadProfile(contact) {
    setProfile(contact)
    if (renewal && contact) setPlan(contact.plan)
    setError('')
  }
  useEffect(() => {
    if (done) receipt.current?.focus()
  }, [done])
  const volunteer = kind === 'volunteers'
  const pledge = kind === 'pledges'
  const choices = upcomingEvents(events).filter((e) => !volunteer || e.groups?.length)
  const current = choices.find((e) => String(e.id) === String(eventId))
  const missingEvent = !!eventId && !current
  const available = member || pledge || choices.length > 0

  async function submit(e) {
    e.preventDefault()
    if (busy || looking || missingEvent) return
    const form = new FormData(e.currentTarget)
    const data = Object.fromEntries(form)
    if (volunteer) data.groupIds = form.getAll('groupIds')
    if (renewal) {
      data.memberId = profile.memberId
      data.invite = renewalLink.invite
      data.year = profile.year
    }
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
      await api(kind, 'POST', { ...data, bringing: data.bringing === 'on' })
      if (renewal) history.replaceState(null, '', location.pathname)
      setDone(true)
    } catch (err) {
      if (profile && !renewal && err.status === 404) {
        setProfile(null)
        setError('Please select GET again to confirm your details before submitting.')
      } else setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <FormPage organization={organization}>
      {done ? (
        <div className="receipt" role="status">
          <Check size={48} aria-hidden="true" />
          <h1>{success}</h1>
          <p>{message}</p>
          {pledge && (
            <a className="text-link" href={forms.pledges.path + (eventId ? '?event=' + eventId : '')}>
              Make another contribution
            </a>
          )}
          {!member && profile && <ForgetAutofill />}
          <a ref={receipt} className="button button-green" href="/">
            Done
          </a>
        </div>
      ) : (
        <>
          <div className="form-kicker">TAGS · Greater St. Louis</div>
          <h1>{title}</h1>
          {renewal && !profile ? (
            <RenewalLookup link={renewalLink} email={email} onLoad={loadProfile} />
          ) : !member && loading ? (
            <p role="status">Loading events…</p>
          ) : !member && offline && (!pledge || eventId) ? (
            <p role="alert">We couldn’t load events. Refresh the page or contact {email}.</p>
          ) : !available ? (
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
              {renewal && (
                <div className="wide id-panel">
                  <strong>{profile.memberId}</strong>
                  <p>Check your details and enter current ages and payment information for {profile.year}.
                    If your contact details have changed, <a className="contact-help" href={'mailto:' + email}>contact TAGS</a>.</p>
                </div>
              )}
              {kind === 'memberships' && (
                <p className="wide">
                  We check the primary applicant’s email, phone number and full name for duplicates.
                  Already a member? Use your renewal link or <a className="contact-help" href={'mailto:' + email}>contact TAGS</a>.
                </p>
              )}
              {member && <MembershipPlan plan={plan} onChange={setPlan} years={renewal ? [profile.year] : undefined} />}
              {!member && (
                <label className="wide">
                  {pledge ? 'Direct my pledge to' : 'Event'}
                  <select
                    name="eventId"
                    value={eventId}
                    onChange={(e) => setEventId(e.target.value)}
                    required={!pledge}
                  >
                    {missingEvent && <option value={eventId} disabled>Choose another option</option>}
                    <option value="">{pledge ? 'TAGS general fund' : 'Choose an event'}</option>
                    {choices.map((ev) => (
                      <option value={ev.id} key={ev.id}>
                        {ev.date} · {ev.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {missingEvent && (
                <p className="wide problem" role="alert">
                  The linked event is unavailable. Choose another option to continue.
                </p>
              )}
              {current && (
                <p className="wide event-choice">
                  {current.title} · {eventDateLabel(current.date)}
                  {current.venue && ' · ' + current.venue}
                </p>
              )}
              {volunteer && current && <VolunteerGroups key={eventId} groups={current.groups} />}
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
                {member && !renewal && <Address />}
              </div>
              {member && (
                <>
                  <FamilyMembers enabled={plan === 'family_annual'} />
                  <MembershipPayment plan={plan} events={choices} email={email} />
                </>
              )}
              <label className="wide">
                Comments (optional)
                <textarea rows="2" name="comments" maxLength={600} />
              </label>
              <p className="wide">
                Your contact information is visible to TAGS administrators.{' '}
                {kind === 'rsvps' && 'Please RSVP once per event. Email TAGS for changes.'}
                {volunteer && 'Email TAGS to change a previous signup.'}
              </p>
              {error && (
                <p className="wide problem" role="alert">
                  {error}
                </p>
              )}
              <button disabled={busy || looking || missingEvent} className="wide button button-green">
                {busy ? 'Submitting…' : cta} <ArrowRight size={18} />
              </button>
            </form>
          )}
        </>
      )}
    </FormPage>
  )
}
