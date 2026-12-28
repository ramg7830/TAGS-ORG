import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Dialog } from './Dialogs'
import { eventDateLabel } from '../content/events'
import { planNames } from '../content/directory'

function DeleteButton({ requestDelete, busy, record }) {
  return (
    <button type="button" className="text-link delete-record" disabled={busy}
      onClick={() => requestDelete(record)}>
      <Trash2 size={16} aria-hidden="true" /> {record.label}
    </button>
  )
}

export function DeleteMembership({ member, requestDelete, busy }) {
  if (!requestDelete || !['approved', 'cancelled'].includes(member.status)) return null
  const { id, status, userId, year, plan, firstName, lastName } = member
  const approved = status === 'approved'
  const label = approved ? 'Delete membership' : 'Delete application'
  return (
    <DeleteButton requestDelete={requestDelete} busy={busy} record={{
      label,
      path: 'memberships/' + id,
      body: { status, userId, year },
      target: `${firstName} ${lastName} · ${planNames[plan]} · ${year} · Application #${id}`,
      impact: 'This permanently removes this application, family details, payment records, receipts and email history. Other terms and signups stay on file.' +
        (approved ? ' If this is the last approved term, the Member ID and autofill access will be retired.' : ''),
    }} />
  )
}

function counted(count, noun) {
  return count + ' ' + noun + (count === 1 ? '' : 's')
}

export function DeleteEvent({ event, requestDelete, busy }) {
  if (!requestDelete) return null
  if (event.hasDonations) return <p>Received donations are linked to this event. You can unpublish it.</p>
  const { id, title, date, venue, revision, signupVersion, rsvpCount, volunteerCount, pledgeCount } = event
  return (
    <DeleteButton requestDelete={requestDelete} busy={busy} record={{
      label: 'Delete event',
      path: 'events/' + id,
      body: { revision, signupVersion },
      target: [title, eventDateLabel(date), venue].filter(Boolean).join(' · '),
      impact: `This permanently removes the event and its volunteer groups, including ${counted(rsvpCount, 'RSVP')}, ${counted(volunteerCount, 'volunteer signup')} and ${counted(pledgeCount, 'pledge')}. General fund pledges are unaffected.`,
    }} />
  )
}

export function DeleteSignup({ kind, row, event, requestDelete, busy }) {
  if (!requestDelete || !row.signupKey) return null
  const description = {
    rsvps: 'RSVP · ' + row.attendee_count + ' attending',
    volunteers: 'Volunteer · ' + row.group_name,
    pledges: 'Pledge · $' + (row.amount_cents / 100).toFixed(2),
  }[kind]
  return (
    <DeleteButton requestDelete={requestDelete} busy={busy} record={{
      label: kind === 'pledges' ? 'Delete pledge' : 'Delete signup',
      path: 'signups/' + kind + '/' + row.signupKey,
      target: [row.first_name + ' ' + row.last_name, row.email, description,
        event ? event.title + ' · ' + eventDateLabel(event.date) : 'TAGS general fund'].join(' · '),
      impact: kind === 'pledges'
        ? 'This permanently removes only this pledge. Other pledges and recorded donations stay on file.'
        : 'This permanently removes only this signup. Other signups, memberships and events stay on file.',
    }} />
  )
}

export function DeleteDialog({ record, close, busy, save }) {
  const [confirmation, setConfirmation] = useState('')
  const ready = !busy && confirmation === 'DELETE'
  function submit(event) {
    event.preventDefault()
    if (!ready) return
    close()
    save(record.path, 'DELETE', { ...record.body, confirm: true }, 'Record permanently deleted.')
  }
  return (
    <Dialog title={record.label} className="delete-dialog" onDismiss={close}>
      <h2>{record.label}?</h2>
      <strong>{record.target}</strong>
      <p>{record.impact}</p>
      <form onSubmit={submit} className="tags-form">
        <label className="wide">This cannot be undone. Type DELETE to confirm.
          <input autoComplete="off" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        </label>
        <div className="record-actions wide">
          <button type="button" className="button secondary" onClick={close}>Cancel</button>
          <button type="submit" className="button remove-confirm" disabled={!ready}>Permanently delete</button>
        </div>
      </form>
    </Dialog>
  )
}
