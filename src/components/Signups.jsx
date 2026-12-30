import { useEffect, useMemo, useRef, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import VolunteerGroups from './VolunteerGroups'
import { api, pledgeRequestId } from '../api'
import { eventDateLabel, stLouisDate } from '../content/events'
import { isActiveTerm } from '../content/directory'
import { signupMembers, memberSuggestions } from '../content/signupMembers'
import { Dialog } from './Dialogs'
import { DeleteSignup } from './PermanentDelete'
import ExcelDownload from './ExcelDownload'
import { rsvpReport } from '../content/reports'

const labels = {
  rsvps: ['RSVPs', 'RSVP', 'Attendees'],
  volunteers: ['Volunteers', 'volunteer', 'Volunteer group'],
  pledges: ['Contribution pledges', 'pledge', 'Pledged'],
}
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const pickerDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const eventLabel = (event) => event ? event.title + ' · ' + eventDateLabel(event.date) : 'TAGS general fund'

function SignupEditor({ kind, event, row, close, busy, save, error, memberships }) {
  const members = useMemo(() => signupMembers(memberships), [memberships])
  const [contact, setContact] = useState({
    firstName: row?.first_name ?? '', lastName: row?.last_name ?? '', email: row?.email ?? '', phone: row?.phone ?? '',
  })
  const [submitted, setSubmitted] = useState(false)
  const requestId = useRef(null)
  const [selectedRef, setSelectedRef] = useState(row?.member_id)
  const { linked, choices, ambiguous } = memberSuggestions(members, contact, selectedRef)
  function changeContact(e) {
    setSelectedRef(null)
    setContact({ ...contact, [e.target.name]: e.target.value })
  }
  function choose({ firstName, lastName, email, phone, memberRef }) {
    setContact({ firstName, lastName, email: email || '', phone: phone || '' })
    setSelectedRef(memberRef)
  }
  const title = (row ? 'Edit ' : 'Add ') + labels[kind][1]
  const groups = event?.groups || []
  const closedGroup = row && kind === 'volunteers' && !groups.some((group) => group.id === row.group_id)

  function submit(e) {
    e.preventDefault()
    if (busy || ambiguous) return
    const form = new FormData(e.currentTarget)
    const body = { ...Object.fromEntries(form), eventId: event?.id ?? 'general', revision: event?.revision }
    if (linked) {
      body.linkMemberRef = linked.memberRef
      body.memberSelected = selectedRef === linked.memberRef
    }
    if (kind === 'volunteers' && !row) body.groupIds = form.getAll('groupIds')
    if (kind === 'rsvps') body.bringing = form.has('bringing')
    if (kind === 'pledges' && !row) {
      requestId.current ??= pledgeRequestId()
      body.requestId = requestId.current
    }
    setSubmitted(true)
    const message = labels[kind][1].replace(/^./, (c) => c.toUpperCase()) + (row ? ' updated.' : ' added.')
    save('signups/' + kind + (row ? '/' + row.signupKey : ''), row ? 'PUT' : 'POST', body,
      ({ memberRef }, dashboard) => {
        if (!memberRef) return message
        const year = Number(stLouisDate().slice(0, 4))
        const active = dashboard.memberships.some((m) => m.memberRef === memberRef && isActiveTerm(m, year))
        return message + ' Linked to ' + memberRef + ' · ' + (active ? 'Active' : 'Inactive') + '.'
      }, close)
  }

  return (
    <Dialog title={title} className="signup-editor" onDismiss={close}>
      <h2>{title}</h2>
      <strong>{eventLabel(event)}</strong>
      {row && <p>Contact changes apply only to this entry.</p>}
      <form className="tags-form" onSubmit={submit}>
        <label>First Name
          <input name="firstName" value={contact.firstName} onChange={changeContact} maxLength={60} required />
        </label>
        <label>Last Name
          <input name="lastName" value={contact.lastName} onChange={changeContact} maxLength={60} required />
        </label>
        <label>Email
          <input name="email" type="email" value={contact.email} onChange={changeContact} maxLength={254} required />
        </label>
        <label>Phone
          <input name="phone" type="tel" value={contact.phone} onChange={changeContact} maxLength={25} required />
        </label>
        <div className="wide signup-match" aria-live="polite">
          {linked ? (
            <p className="member-linked">Will link to <strong>{linked.firstName} {linked.lastName}</strong> · {linked.memberRef} · {linked.memberStatus}</p>
          ) : choices.length ? (
            <>
              <p>{ambiguous
                ? 'Several memberships match. Choose the correct Member ID to continue.'
                : 'Choose a matching member to fill in their details, or continue entering a guest.'}</p>
              <div className="signup-choices">
                {choices.map((card) => (
                  <button type="button" key={card.memberRef} onClick={() => choose(card)}>
                    <span><strong>{card.firstName} {card.lastName}</strong> · {card.memberRef} · {card.memberStatus}
                      <small>{card.email} · {card.phone}</small>
                    </span>
                    <b>Use member</b>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p>Enter a full name, email or phone to find a member. A unique match on all four fields links automatically.</p>
          )}
        </div>
        {kind === 'rsvps' && (
          <>
            <label>Number of attendees
              <input name="attendees" type="number" min={1} max={100} defaultValue={row?.attendee_count ?? 1} required />
            </label>
            {!!event.bathukamma && (
              <label className="tick">
                <input name="bringing" type="checkbox" defaultChecked={!!row?.bringing_bathukamma} />
                Bringing Bathukamma
              </label>
            )}
          </>
        )}
        {kind === 'volunteers' && !row && <VolunteerGroups groups={groups} />}
        {kind === 'volunteers' && row && (
          <label className="wide">Volunteer group
            <select name="groupId" required defaultValue={row?.group_id ?? ''}>
              <option value="" disabled>Select a group</option>
              {closedGroup && <option value={row.group_id}>{row.group_name} (closed)</option>}
              {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </label>
        )}
        {kind === 'pledges' && (
          <label className="wide">Pledge amount (USD)
            <input name="amount" type="number" min="0.01" max="9999999.99" step="0.01" required
              defaultValue={row ? (row.amount_cents / 100).toFixed(2) : ''} />
          </label>
        )}
        <label className="wide">Comments (optional)
          <textarea rows={3} name="comments" maxLength={600} defaultValue={row?.comments ?? ''} />
        </label>
        {submitted && error && <p className="problem wide" role="alert">{error}</p>}
        <div className="record-actions wide">
          <button type="button" className="button secondary" onClick={close} disabled={busy}>Cancel</button>
          <button className="button button-green" disabled={busy || ambiguous}>{busy ? 'Saving…' : row ? 'Save changes' : title}</button>
        </div>
      </form>
    </Dialog>
  )
}

export function SignupTable({ kind, rows, event, edit, busy, requestDelete }) {
  const [title, singular, detail] = labels[kind]
  const showAffiliation = kind === 'volunteers' || kind === 'pledges'
  const columnCount = 5 + (showAffiliation ? 1 : 0) + (edit ? 1 : 0)
  return (
    <table className="signup-table" aria-label={title}>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Member ID</th>
          {showAffiliation && <th scope="col">Affiliation</th>}
          <th scope="col">Contact</th>
          <th scope="col">{detail}</th>
          <th scope="col">Comments</th>
          {edit && <th scope="col">Actions</th>}
        </tr>
      </thead>
      <tbody>
        {!rows.length && (
          <tr><td className="signup-empty" colSpan={columnCount}>No {kind === 'rsvps' ? title : title.toLowerCase()} yet.</td></tr>
        )}
        {rows.map((row, i) => (
          <tr key={row.signupKey || i}>
            <td data-label="Name">
              <strong>{row.first_name} {row.last_name}</strong>
            </td>
            <td data-label="Member ID" className="signup-member-id">
              {row.member_id || '—'}
              {row.member_id && row.memberStatus && (
                <span className={'member-status ' + row.memberStatus.toLowerCase()}>{row.memberStatus}</span>
              )}
            </td>
            {showAffiliation && <td data-label="Affiliation">{row.affiliation}</td>}
            <td data-label="Contact" className="signup-contact">
              {row.email && <a href={'mailto:' + row.email}>{row.email}</a>}
              <div>{row.phone}</div>
            </td>
            <td data-label={detail} className="signup-detail">
              {kind === 'rsvps' && (
                <>
                  {row.attendee_count}
                  {row.bringing_bathukamma != null && <small>Bringing Bathukamma · {row.bringing_bathukamma ? 'Yes' : 'No'}</small>}
                </>
              )}
              {kind === 'volunteers' && row.group_name}
              {kind === 'pledges' && usd.format(row.amount_cents / 100)}
            </td>
            <td data-label="Comments" className="signup-comments">{row.comments || '—'}</td>
            {edit && (
              <td className="signup-actions">
                <button type="button" className="text-link" disabled={busy}
                  aria-label={`Edit ${singular} for ${row.first_name} ${row.last_name}`} onClick={() => edit(row)}>
                  <Pencil size={15} aria-hidden="true" /> Edit
                </button>
                <DeleteSignup kind={kind} row={row} event={event} busy={busy} requestDelete={requestDelete} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function Signups({ events, tabs, admin, memberships = [], onExpired, version, requestDelete, busy, save, error }) {
  const [selected, setSelected] = useState('')
  const [fund, setFund] = useState(false)
  const [active, setActive] = useState(tabs[0])
  const [result, setResult] = useState(null)
  const [editing, setEditing] = useState(null)
  const kind = tabs.includes(active) ? active : tabs[0]
  const pledges = kind === 'pledges'
  const general = pledges && (fund || !events.length)
  const current = general ? null : events.find((e) => String(e.id) === selected) ||
    events.find((e) => e.date >= stLouisDate()) || events[0]
  const scope = general ? 'general' : String(current?.id ?? '')
  const loaded = result?.scope === scope && result.version === version
  const rows = loaded && result.data?.[kind]
  const noGroups = kind === 'volunteers' && !current?.groups?.length

  useEffect(() => {
    if (!scope) return
    let live = true
    api('admin/roster/' + scope)
      .then((data) => { if (live) setResult({ scope, version, data }) })
      .catch((e) => {
        if (!live) return
        if (e.status === 401) onExpired()
        else setResult({ scope, version, error: e.message })
      })
    return () => { live = false }
  }, [scope, version])

  function selectEvent(value) {
    setFund(value === 'general')
    if (value !== 'general') setSelected(value)
  }
  function navigate(e) {
    const index = tabs.indexOf(kind)
    const move = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[e.key]
    if (move === undefined) return
    e.preventDefault()
    const next = (move + tabs.length) % tabs.length
    setActive(tabs[next])
    e.currentTarget.children[next].focus()
  }

  const panel = (
    <div className="signup-panel">
      <div className="panel-head signup-toolbar">
        {scope ? (
          <select aria-label={pledges ? 'Pledges for' : 'Signups for'} value={scope} onChange={(e) => selectEvent(e.target.value)}>
            {pledges && <option value="general">TAGS general fund</option>}
            {events.map((ev) => (
              <option value={ev.id} key={ev.id}>
                {ev.title} · {pickerDate.format(new Date(ev.date + 'T00:00:00Z'))}
              </option>
            ))}
          </select>
        ) : <p>No events available.</p>}
        {admin && rows && (
          <div className="record-actions">
            {kind === 'rsvps' && <ExcelDownload title="Download RSVPs for the selected event"
              disabled={busy || !rows.length} createReport={() => rsvpReport(current, rows)} />}
            <button className="button button-green" disabled={busy || noGroups} onClick={() => setEditing({ row: null })}>
              <Plus size={17} /> Add {labels[kind][1]}
            </button>
          </div>
        )}
      </div>
      {scope && !loaded && <p role="status">Loading…</p>}
      {loaded && result.error && <p role="alert" className="problem">{result.error}</p>}
      {admin && current && noGroups && <p>Add a volunteer group in Events to enable new signups.</p>}
      {rows && (
        <SignupTable rows={rows} kind={kind} event={current} busy={busy} requestDelete={requestDelete}
          edit={admin ? (row) => setEditing({ row }) : null} />
      )}
    </div>
  )

  return (
    <>
      <h2>{pledges ? labels.pledges[0] : 'Signups'}</h2>
      {pledges ? panel : (
        <>
          <div className="signup-tabs" role="tablist" aria-label="Signup type" onKeyDown={navigate}>
            {tabs.map((key) => (
              <button key={key} id={'tab-' + key} role="tab" aria-selected={kind === key}
                aria-controls={'panel-' + key} tabIndex={kind === key ? 0 : -1} onClick={() => setActive(key)}>
                {labels[key][0]}
              </button>
            ))}
          </div>
          {tabs.map((key) => (
            <section key={key} role="tabpanel" id={'panel-' + key} aria-labelledby={'tab-' + key} hidden={key !== kind}>
              {key === kind && panel}
            </section>
          ))}
        </>
      )}
      {admin && editing && (
        <SignupEditor memberships={memberships} row={editing.row} kind={kind} event={current} close={() => setEditing(null)}
          busy={busy} error={error} save={save} />
      )}
    </>
  )
}
