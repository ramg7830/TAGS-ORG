import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  ClipboardCheck,
  Menu,
  X,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  UserRound,
  UsersRound,
  Landmark,
  ContactRound,
  ClipboardList,
  HandCoins,
  ShieldCheck,
} from 'lucide-react'
import { Brand } from './Header'
import { api, clockTime } from '../api'
import { DeleteDialog, DeleteEvent } from './PermanentDelete'
import Signups from './Signups'
import MemberDirectory from './MemberDirectory'
import { MembershipReview } from './MembershipReview'
import { adminEventsByYear, eventDateLabel, stLouisDate } from '../content/events'
import Trustees from './Trustees'
import { Portrait } from './Team'
import UserAccess from './UserAccess'
import PasswordForm from './PasswordForm'
import { allowed, signupFeatures } from '../content/permissions'

const tabs = [
  ['members', 'Members', UsersRound, 'members'],
  ['approvals', 'Membership approvals', ClipboardCheck, 'members'],
  ['events', 'Events', CalendarDays, 'events'],
  ['signups', 'Signups', ClipboardList],
  ['pledges', 'Contribution pledges', HandCoins],
  ['committee', 'Executive Committee', Landmark, 'committee'],
  ['trustees', 'Trustees', ContactRound, 'trustees'],
  ['access', 'User access', ShieldCheck],
]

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

function EventsPanel({ items, write, requestDelete, ...props }) {
  const [editing, setEditing] = useState(null)
  if (editing) return <EventEditor {...props} item={editing} close={() => setEditing(null)} />
  const today = stLouisDate()
  return (
    <>
      <div className="panel-head">
        <h2>Events</h2>
        {write && (
          <button className="button button-green" onClick={() => setEditing({})}>
            <Plus size={17} /> Add event
          </button>
        )}
      </div>
      {!items && <p>You can create events. Viewing saved events requires read access.</p>}
      {items?.length === 0 && <p className="quiet">No events yet.</p>}
      {adminEventsByYear(items || []).map(([year, events]) => (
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
                {e.details && <p>{e.details}</p>}
                {!!e.groups.length && <p>Volunteer groups · {e.groups.map((g) => g.name).join(', ')}</p>}
              </div>
              {write && (
                <div className="record-actions">
                  <button className="button secondary" disabled={props.busy} onClick={() => setEditing(e)}>
                    Edit event
                  </button>
                  <DeleteEvent event={e} busy={props.busy} requestDelete={requestDelete} />
                </div>
              )}
            </article>
          ))}
        </section>
      ))}
    </>
  )
}

function Offices({ data, save, busy }) {
  const write = allowed(data.permissions, 'committee', 'WRITE')
  const remove = allowed(data.permissions, 'committee', 'DELETE')
  return (
    <>
      <h2>Executives Committee</h2>
      <p>
        {write
          ? 'Assign up to one office per trustee.'
          : remove
            ? 'Select Position open to clear a seat.'
            : 'Read-only access to current officers.'}
      </p>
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
            <select name="trustee" disabled={!write && !remove} defaultValue={c.id || ''}>
              <option value="" disabled={!!c.id && !remove}>
                Position open
              </option>
              {(write ? data.trustees || data.officeChoices : c.id ? [c] : []).map((t) => (
                <option value={t.id} key={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        {(write || remove) && (
          <button className="button button-green" disabled={busy}>
            Save roles
          </button>
        )}
      </form>
    </>
  )
}

export default function Admin({ organization, entry, clearEntry }) {
  const [changing, setChanging] = useState(false)
  const [data, setData] = useState(null)
  const [removal, setRemoval] = useState(null)
  const requestDelete = data?.isSuperAdmin ? setRemoval : undefined
  const [menuOpen, setMenuOpen] = useState(false)
  const can = (key, action) => allowed(data.permissions, key, action)
  const signupTabs = data ? signupFeatures.filter((key) => can(key)) : []
  const visible = data
    ? tabs.filter(([page, , , key]) => {
        if (page === 'members') return can('members')
        if (page === 'access') return data.isAdmin
        if (page === 'signups') return signupTabs.length > 0
        if (page === 'pledges') return can('pledges')
        return (
          can(key) || can(key, 'WRITE') || (['trustees', 'committee'].includes(key) && can(key, 'DELETE'))
        )
      })
    : []
  const tab = visible.some(([page]) => page === entry.page) ? entry.page : visible[0]?.[0]
  const pending = data?.memberships?.filter((m) => m.status === 'pending') ?? []
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(true)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    setMenuOpen(false)
    setRemoval(null)
    setChanging(false)
    setNotice('')
    setError('')
    window.scrollTo(0, 0)
  }, [entry.page ?? 'members'])
  function expire() {
    setRemoval(null)
    setChanging(false)
    setData(null)
    setNotice('')
    setError('Session expired. Sign in again.')
  }
  useEffect(() => {
    window.scrollTo(0, 0)
    if (entry.mode !== 'login') {
      setBusy(false)
      return
    }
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
        response = await api('admin/' + path, method, body)
        saved = true
      }
      if (path === 'logout') {
        setData(null)
        return
      }
      after?.(response)
      const dashboard = await api('admin/dashboard')
      setData(dashboard)
      setVersion((v) => v + 1)
      setNotice(typeof message === 'function' ? message(response, dashboard) : message)
    } catch (e) {
      if (e.status === 401 && data) expire()
      else setError(saved ? 'Saved. Refresh to see the latest changes.' : e.message)
    } finally {
      setBusy(false)
      if (path) window.scrollTo(0, 0)
    }
  }
  return (
    <div className="admin-page">
      <header className="admin-top">
        <div className="wrap">
          <Brand organization={organization} />
          {data?.profile && (
            <div className="signed-in-profile" role="group" aria-label="Signed in as">
              {data.profile.photo ? (
                <Portrait member={data.profile} />
              ) : (
                <UserRound size={40} aria-hidden="true" />
              )}
              <div>
                <div className="profile-name">
                  <strong>
                    {data.profile.firstName} {data.profile.lastName}
                  </strong>
                  <span>{data.isSuperAdmin ? 'Super-Admin' : data.isAdmin ? 'Admin' : 'Staff'}</span>
                </div>
                <div className="profile-email">{data.profile.email}</div>
              </div>
            </div>
          )}
          <a href="#home">
            <ArrowLeft size={16} /> Public site
          </a>
          {data && !changing && (
            <button disabled={busy} onClick={() => save('logout', 'POST', {})}>
              <LogOut size={16} /> Sign out
            </button>
          )}
        </div>
      </header>
      <main className={'wrap admin-main' + (data && !changing ? '' : ' login-main')}>
        {data && !changing && (
          <>
            <div className="panel-head admin-heading">
              <h1>Administration</h1>
              {!data.isSuperAdmin && (
                <button className="text-link" disabled={busy} onClick={() => {
                  setNotice('')
                  setError('')
                  setChanging(true)
                }}>
                  <KeyRound size={16} /> Change password
                </button>
              )}
              <button
                className="text-link"
                disabled={busy}
                onClick={() => save(null, null, null, 'Up to date.')}
              >
                <RefreshCw size={16} /> Refresh
              </button>
            </div>
            <div className="admin-sidebar">
              <button className="admin-menu-toggle" aria-expanded={menuOpen}
                aria-controls="admin-links" onClick={() => setMenuOpen(!menuOpen)}>
                {menuOpen ? <X size={18} /> : <Menu size={18} />}
                {visible.find(([page]) => page === tab)?.[1] || 'Menu'}
              </button>
              <nav aria-label="Administration" id="admin-links" className={menuOpen ? 'is-open' : ''}>
                {visible.map(([page, name, Icon]) => (
                  <a key={page} href={'#admin/' + page}
                    aria-current={tab === page ? 'page' : undefined}
                    onClick={(event) => {
                      if (busy) event.preventDefault()
                      else setMenuOpen(false)
                    }}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {name}
                    {page === 'approvals' && pending.length > 0 && <span>{pending.length}</span>}
                  </a>
                ))}
              </nav>
            </div>
          </>
        )}
        <div className="admin-content">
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
          {!data || changing ? (
            busy ? (
              <p role="status">Checking access…</p>
            ) : (
              <PasswordForm
                key={changing ? 'change' : 'signin'}
                entry={changing ? { mode: 'change' } : entry}
                profile={data?.profile}
                onLogin={(dashboard) => {
                  clearEntry()
                  setError('')
                  setNotice('')
                  setData(dashboard)
                }}
                onChanged={() => {
                  clearEntry()
                  if (changing) setNotice('Password saved. Sign in with your new password.')
                  setChanging(false)
                  setData(null)
                  setError('')
                }}
                onCancel={() => setChanging(false)}
                onExpired={expire}
              />
            )
          ) : (
            <section className="admin-panel" aria-busy={busy}>
              {!tab && (
                <p>No dashboard tools are available for your permissions. Contact a TAGS administrator.</p>
              )}
              {tab === 'access' && (
                <UserAccess
                  isSuperAdmin={data.isSuperAdmin}
                  emailConfigured={data.emailConfigured}
                  trustees={data.trustees}
                  save={save}
                  busy={busy}
                  version={version}
                  onExpired={expire}
                />
              )}
              {tab === 'members' && (
                <MemberDirectory
                  admin={data.isAdmin}
                  localPreview={data.localPreview}
                  requestDelete={requestDelete}
                  items={data.memberships}
                  write={can('members', 'WRITE')}
                  save={save}
                  busy={busy}
                  error={error}
                  events={data.events || data.signupEvents || []}
                  email={organization.email}
                  emailConfigured={data.emailConfigured}
                />
              )}
              {tab === 'approvals' && (
                <MembershipReview
                  requestDelete={requestDelete}
                  key={version}
                  items={can('members') ? pending : null}
                  declined={data.memberships?.filter((m) => m.status === 'cancelled')}
                  write={can('members', 'WRITE')}
                  save={save}
                  busy={busy}
                  emailConfigured={data.emailConfigured}
                />
              )}
              {tab === 'events' && (
                <EventsPanel
                  requestDelete={requestDelete}
                  write={can('events', 'WRITE')}
                  key={version}
                  items={data.events}
                  save={save}
                  busy={busy}
                />
              )}
              {tab === 'trustees' && <Trustees key={version} data={data} save={save} busy={busy} />}
              {tab === 'committee' && <Offices data={data} save={save} busy={busy} />}
              {(tab === 'signups' || tab === 'pledges') && (
                <Signups
                  key={tab}
                  requestDelete={requestDelete}
                  version={version}
                  busy={busy}
                  events={data.events || data.signupEvents}
                  tabs={tab === 'pledges' ? ['pledges'] : signupTabs}
                  admin={data.isAdmin}
                  memberships={data.memberships}
                  save={save}
                  error={error}
                  onExpired={expire}
                />
              )}
            </section>
          )}
        </div>
      </main>
      {removal && requestDelete && (
        <DeleteDialog record={removal} close={() => setRemoval(null)} busy={busy} save={save} />
      )}
    </div>
  )
}
