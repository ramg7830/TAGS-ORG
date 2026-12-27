import { MemberReceipt } from './MemberId'
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  Check,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  UsersRound,
  Landmark,
  ContactRound,
  ClipboardList,
} from 'lucide-react'
import { Brand } from './Header'
import { api, clockTime } from '../api'
import {
  approvalReason,
  declineReasonLimit,
  formatDues,
  plans,
  validDeclineReason,
} from '../content/membership'
import { adminEventsByYear, eventDateLabel, stLouisDate } from '../content/events'
import Trustees from './Trustees'

const tabs = [
  ['Members', UsersRound],
  ['Events', CalendarDays],
  ['Signups', ClipboardList],
  ['Executives Committee', Landmark],
  ['Trustees', ContactRound],
]

function Login({ onLogin, busy }) {
  return (
    <div className="sign-in">
      <KeyRound size={30} aria-hidden="true" />
      <h1>Admin sign in</h1>
      <p>For TAGS administrators only. Members and volunteers can sign up on the public site.</p>
      <form
        className="tags-form"
        onSubmit={(e) => {
          e.preventDefault()
          onLogin(Object.fromEntries(new FormData(e.currentTarget)))
        }}
      >
        <label className="wide">
          Admin email
          <input type="email" required name="email" autoComplete="username" />
        </label>
        <label className="wide">
          Sign-in key
          <input type="password" required name="key" autoComplete="current-password" />
        </label>
        <button className="button button-green wide" disabled={busy}>
          Sign in
        </button>
      </form>
    </div>
  )
}

const emailLabels = {
  receipt: 'Application receipt',
  review: 'TAGS alert',
  confirmation: 'Confirmation',
  approval: 'TAGS approval alert',
  decline: 'Member decline notice',
  decline_alert: 'TAGS decline alert',
}

function DecisionForm({ member, status, busy, save, cancel }) {
  const declining = status === 'cancelled'
  const [reason, setReason] = useState('')
  const disabled = busy || (declining && !validDeclineReason(reason))
  function submit(event) {
    event.preventDefault()
    if (disabled) return
    save(
      'memberships/' + member.id,
      'PATCH',
      declining ? { status, declineReason: reason.trim() } : { status },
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
          <p className="wide">
            Approval reason · <strong>{approvalReason}</strong>
          </p>
          <p className="wide">
            Confirm that TAGS received{' '}
            {member.amountDueCents != null ? formatDues(member.amountDueCents) : 'the membership fee'} for{' '}
            {member.firstName} {member.lastName}. Both the member and TAGS will receive this reason by email.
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
          {declining ? 'Confirm decline' : 'Confirm approval'}
        </button>
      </div>
    </form>
  )
}

function Applications({ items, save, busy, emailConfigured }) {
  const [status, setStatus] = useState('pending')
  const [decision, setDecision] = useState(null)
  const [replacement, setReplacement] = useState(null)
  const filtered = items.filter((item) => item.status === status)
  return (
    <>
      <div className="panel-head">
        <h2>Membership applications</h2>
        <select
          aria-label="Filter applications"
          value={status}
          onChange={(e) => {
            setDecision(null)
            setStatus(e.target.value)
          }}
        >
          <option value="pending">Pending review</option>
          <option value="approved">Approved</option>
          <option value="cancelled">Declined</option>
        </select>
      </div>
      <p>Approve a registration here. Track dues and payments separately.</p>
      {!emailConfigured && (
        <p className="problem">
          Membership emails are paused.{' '}
          {['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) ? (
            <>
              This local preview needs its own key. Run <code>npm run email:local</code> in TAGS-ORG and
              restart the preview.
            </>
          ) : (
            'Configure the Resend secret for this Worker.'
          )}
        </p>
      )}
      {replacement && (
        <div className="replacement">
          <p>Replacement for {replacement.name}. Share the new code privately with the verified member.</p>
          <MemberReceipt memberId={replacement.memberId} />
          <button className="text-link" onClick={() => setReplacement(null)}>
            Hide code
          </button>
        </div>
      )}
      {items.length === 200 && (
        <p>Showing up to 200 applications, pending first. Refresh after reviewing a batch.</p>
      )}
      {!filtered.length && <p className="quiet">No applications in this view.</p>}
      {filtered.map((m) => (
        <article className="record" key={m.id}>
          <div>
            <strong>
              {m.firstName} {m.lastName}
            </strong>
            <p>
              {m.plan === 'life' ? 'Life membership' : plans[m.plan]} · {m.year}
            </p>
            {m.age != null && (
              <p>
                Age {m.age} · {m.gender}
              </p>
            )}
            {m.familyMembers.length > 0 && (
              <div className="review-family">
                <b>Family members</b>
                {m.familyMembers.map((relative, i) => (
                  <p key={i}>
                    {relative.firstName} {relative.lastName} · Age {relative.age} · {relative.gender}
                  </p>
                ))}
              </div>
            )}
            <a href={'mailto:' + m.email}>{m.email}</a> · {m.phone}
            <p>Member ID · {m.memberRef}</p>
            {Object.entries(m.emails ?? {}).map(([kind, state]) => (
              <p key={kind}>
                {emailLabels[kind]} · {state === 'accepted' ? 'Accepted by email provider' : state}
              </p>
            ))}
            {emailConfigured && Object.values(m.emails ?? {}).includes('queued') && (
              <button
                className="text-link"
                disabled={busy}
                type="button"
                onClick={() =>
                  save(
                    'memberships/' + m.id + '/emails',
                    'POST',
                    {},
                    'Checked the queue. See the email status for this membership.',
                  )
                }
              >
                Send queued emails
              </button>
            )}
            {m.amountDueCents != null && <p>Membership fee · {formatDues(m.amountDueCents)}</p>}
            <p>Payment transaction ID · {m.transactionId || 'Not provided on original application'}</p>
            {m.street1 && (
              <p>
                Address ·{' '}
                {[m.street1, m.street2, m.city, m.county, m.state, m.zip, m.country]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            )}
            {m.comments && <p>{m.comments}</p>}
            {m.approvalReason && (
              <p>
                <b>Approval reason</b> · {m.approvalReason}
              </p>
            )}
            {m.declineReason && (
              <p className="decline-note">
                <b>Decline reason</b>
                {' · '}
                {m.declineReason}
              </p>
            )}
          </div>
          {status === 'approved' && (
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    'Have you verified this member’s identity? This will invalidate their previous autofill code.',
                  )
                )
                  save('memberships/' + m.id + '/reissue', 'POST', {}, 'Replacement issued.', (result) =>
                    setReplacement({ ...result, name: m.firstName + ' ' + m.lastName }),
                  )
              }}
            >
              Replace autofill code
            </button>
          )}
          {status === 'pending' && decision?.id === m.id && (
            <DecisionForm
              status={decision.status}
              member={m}
              busy={busy}
              save={save}
              cancel={() => setDecision(null)}
            />
          )}
          {status === 'pending' && decision?.id !== m.id && (
            <div className="record-actions">
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => setDecision({ id: m.id, status: 'cancelled' })}
              >
                Decline
              </button>
              <button
                className="button button-green"
                disabled={busy}
                onClick={() => setDecision({ id: m.id, status: 'approved' })}
              >
                <Check size={16} /> Approve
              </button>
            </div>
          )}
        </article>
      ))}
    </>
  )
}

function EventEditor({ item, save, busy, close }) {
  function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const body = {
      ...Object.fromEntries(form),
      published: form.has('published'),
      bathukamma: form.has('bathukamma'),
      revision: item.revision,
    }
    save(
      item.id ? 'events/' + item.id : 'events',
      item.id ? 'PUT' : 'POST',
      body,
      body.published ? 'Event published.' : 'Event saved as a draft.',
      close,
    )
  }
  return (
    <>
      <div className="panel-head">
        <h2>{item.id ? 'Edit event' : 'New event'}</h2>
        <button onClick={close} className="text-link" disabled={busy}>
          Cancel
        </button>
      </div>
      <form className="tags-form" onSubmit={submit}>
        <label className="wide">
          Event name
          <input name="title" required defaultValue={item.title} maxLength={100} />
        </label>
        <label>
          Date
          <input name="date" type="date" required defaultValue={item.date} />
        </label>
        <label>
          Start time (Central)
          <input name="time" type="time" defaultValue={item.time} />
        </label>
        <label className="wide">
          Location
          <input name="venue" maxLength={200} defaultValue={item.venue} />
        </label>
        <label className="wide">
          Event details
          <textarea name="details" maxLength={1500} rows={3} defaultValue={item.details} />
        </label>
        <label className="wide">
          Volunteer groups, separated by commas
          <input
            name="groups"
            placeholder="Cooking, Park decoration, Food pickup"
            maxLength={600}
            defaultValue={item.groups?.map((g) => g.name).join(', ')}
          />
        </label>
        <p className="wide">Leave blank to close volunteering. Removing a group keeps existing signups.</p>
        <label className="tick wide">
          <input name="bathukamma" type="checkbox" defaultChecked={!!item.bathukamma} />
          Ask if guests are bringing a Bathukamma
        </label>
        <label className="tick wide">
          <input name="published" type="checkbox" defaultChecked={!!item.published} />
          Publish and accept signups through the event date
        </label>
        <button className="button button-green" disabled={busy}>
          Save event
        </button>
      </form>
    </>
  )
}

function EventsPanel({ items, ...props }) {
  const [editing, setEditing] = useState(null)
  if (editing) return <EventEditor {...props} item={editing} close={() => setEditing(null)} />
  const today = stLouisDate()
  return (
    <>
      <div className="panel-head">
        <h2>Events</h2>
        <button className="button button-green" onClick={() => setEditing({})}>
          <Plus size={17} /> Add event
        </button>
      </div>
      {!items.length && <p className="quiet">Add your first confirmed event or save a draft.</p>}
      {adminEventsByYear(items).map(([year, events]) => (
        <section className="event-year" key={year} aria-labelledby={'event-year-' + year}>
          <h3 id={'event-year-' + year}>{year}</h3>
          {events.map((e) => (
            <article className="record" key={e.id}>
              <div>
                <span className="form-kicker">
                  {!e.published ? 'Draft' : e.date < today ? 'Past' : 'Published'}
                </span>
                <h4>{e.title}</h4>
                <p>
                  {eventDateLabel(e.date)} {clockTime(e.time)}
                </p>
                <p>{e.venue}</p>
              </div>
              <button className="button secondary" onClick={() => setEditing(e)}>
                Edit event
              </button>
            </article>
          ))}
        </section>
      ))}
    </>
  )
}

function Offices({ data, save, busy }) {
  return (
    <>
      <h2>Executives Committee</h2>
      <p>Assign up to one office per trustee. Manage the list of available names under Trustees.</p>
      <form
        className="tags-form"
        key={data.revision}
        onSubmit={(e) => {
          e.preventDefault()
          const assignments = new FormData(e.currentTarget).getAll('trustee').map((id) => id || null)
          save('offices', 'PUT', { assignments, revision: data.revision }, 'Executives Committee updated.')
        }}
      >
        {data.committee.map((c) => (
          <label key={c.role}>
            {c.role}
            <select name="trustee" defaultValue={c.id || ''}>
              <option value="">Position open</option>
              {data.trustees.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button className="button button-green" disabled={busy}>
          Save roles
        </button>
      </form>
    </>
  )
}

function Signups({ events, onExpired }) {
  const [event, setEvent] = useState(
    String(events.find((e) => e.date >= stLouisDate())?.id || events[0]?.id || 'general'),
  )
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setRows(null)
    setError('')
    api('admin/roster/' + event)
      .then((d) => {
        if (active) setRows(d)
      })
      .catch((e) => {
        if (!active) return
        if (e.status === 401) onExpired()
        else setError(e.message)
      })
    return () => {
      active = false
    }
  }, [event])
  return (
    <>
      <h2>Signups and pledges</h2>
      <select
        className="roster-picker"
        aria-label="Signups for"
        value={event}
        onChange={(e) => setEvent(e.target.value)}
      >
        <option value="general">TAGS general fund</option>
        {events.map((ev) => (
          <option value={ev.id} key={ev.id}>
            {ev.title} · {eventDateLabel(ev.date)}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="problem">
          {error}
        </p>
      )}
      {!rows && !error && <p>Loading…</p>}
      {rows &&
        Object.entries({ rsvps: 'RSVPs', volunteers: 'Volunteers', pledges: 'Contribution pledges' }).map(
          ([key, title]) =>
            (event !== 'general' || key === 'pledges') && (
              <section className="roster" key={key}>
                <h3>{title}</h3>
                {!rows[key].length && <p>No entries yet.</p>}
                {rows[key].map((r, i) => (
                  <article key={i} className="record">
                    <div>
                      <strong>
                        {r.first_name} {r.last_name}
                      </strong>
                      <p>
                        <a href={'mailto:' + r.email}>{r.email}</a> · {r.phone}
                      </p>
                      {r.member_id && <p>Member ID · {r.member_id}</p>}
                      <p>{r.comments}</p>
                    </div>
                    <div>
                      {key === 'rsvps' ? (
                        <>
                          {r.attendee_count} attending
                          {r.bringing_bathukamma != null && (
                            <p>Bringing Bathukamma · {r.bringing_bathukamma ? 'Yes' : 'No'}</p>
                          )}
                        </>
                      ) : key === 'volunteers' ? (
                        r.group_name
                      ) : (
                        (r.amount_cents / 100).toLocaleString('en-US', {
                          style: 'currency',
                          currency: 'USD',
                        }) + ' pledged'
                      )}
                    </div>
                  </article>
                ))}
              </section>
            ),
        )}
    </>
  )
}

export default function Admin({ organization }) {
  const [data, setData] = useState(null)
  const [tab, setTab] = useState('Members')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(true)
  const [version, setVersion] = useState(0)
  function expire() {
    setData(null)
    setNotice('')
    setError('Session expired. Sign in again.')
  }
  useEffect(() => {
    window.scrollTo(0, 0)
    let active = true
    api('admin/dashboard')
      .then((d) => {
        if (active) setData(d)
      })
      .catch((e) => {
        if (active && e.status !== 401) setError(e.message)
      })
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    if (!data) return
    const timer = setTimeout(expire, Math.max(0, data.deadline * 1000 - Date.now()))
    return () => clearTimeout(timer)
  }, [data])
  async function save(path, method, body, message, after) {
    if (busy) return
    setBusy(true)
    setNotice('')
    setError('')
    let saved = false
    let response
    try {
      if (path) {
        response = await api(path === 'login' ? 'login' : 'admin/' + path, method, body)
        saved = true
      }
      if (path === 'logout') {
        setData(null)
        setTab('Members')
        return
      }
      after?.(response)
      setData(await api('admin/dashboard'))
      setVersion((v) => v + 1)
      setNotice(message)
    } catch (e) {
      if (e.status === 401 && data) expire()
      else setError(saved ? 'Saved. Refresh to see the latest changes.' : e.message)
    } finally {
      setBusy(false)
      if (path && path !== 'login') window.scrollTo(0, 0)
    }
  }
  return (
    <div className="admin-page">
      <header className="admin-top">
        <div className="wrap">
          <Brand organization={organization} />
          <a href="#home">
            <ArrowLeft size={16} /> Public site
          </a>
          {data && (
            <button disabled={busy} onClick={() => save('logout', 'POST', {})}>
              <LogOut size={16} /> Sign out
            </button>
          )}
        </div>
      </header>
      <main className={'wrap admin-main' + (data ? '' : ' login-main')}>
        {data && (
          <>
            <div className="panel-head">
              <h1>Administration</h1>
              <button
                className="text-link"
                disabled={busy}
                onClick={() => save(null, null, null, 'Up to date.')}
              >
                <RefreshCw size={16} /> Refresh
              </button>
            </div>
            <nav aria-label="Administration">
              {tabs.map(([name, Icon]) => (
                <button
                  key={name}
                  aria-pressed={tab === name}
                  disabled={busy}
                  onClick={() => {
                    setTab(name)
                    setNotice('')
                    setError('')
                  }}
                >
                  <Icon size={18} />
                  {name}
                </button>
              ))}
            </nav>
          </>
        )}
        {error && (
          <p role="alert" className="problem">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
        {!data ? (
          busy ? (
            <p role="status">Checking access…</p>
          ) : (
            <Login busy={busy} onLogin={(body) => save('login', 'POST', body, '')} />
          )
        ) : (
          <section className="admin-panel" aria-busy={busy}>
            {tab === 'Members' && (
              <Applications
                items={data.memberships}
                save={save}
                busy={busy}
                emailConfigured={data.emailConfigured}
              />
            )}
            {tab === 'Events' && <EventsPanel key={version} items={data.events} save={save} busy={busy} />}
            {tab === 'Trustees' && <Trustees key={version} data={data} save={save} busy={busy} />}
            {tab === 'Executives Committee' && <Offices data={data} save={save} busy={busy} />}
            {tab === 'Signups' && <Signups key={version} events={data.events} onExpired={expire} />}
          </section>
        )}
      </main>
    </div>
  )
}
