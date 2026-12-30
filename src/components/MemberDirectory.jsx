import { Fragment, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, RotateCw, Search } from 'lucide-react'
import { columns, directoryRows, filterMembers, planNames } from '../content/directory'
import { stLouisDate, upcomingEvents } from '../content/events'
import { MemberDetails } from './MembershipReview'
import { AgeGender, collectFamily, FamilyMembers, MembershipPayment, MembershipPlan } from './Membership'
import { MemberReceipt } from './MemberId'
import { Dialog } from './Dialogs'
import ExcelDownload from './ExcelDownload'
import { memberReport } from '../content/reports'

const pageSize = 20
const emptyFilters = { search: '', activity: '', plan: '', year: '' }
const localYear = () => Number(stLouisDate().slice(0, 4))

function Renewal({ member, close, save, busy, error, email, events }) {
  const [plan, setPlan] = useState(member.plan)
  const [submitted, setSubmitted] = useState(false)
  function submit(event) {
    event.preventDefault()
    if (busy) return
    const body = Object.fromEntries(new FormData(event.currentTarget))
    body.familyMembers = collectFamily(body)
    setSubmitted(true)
    save('memberships/' + member.id + '/renew', 'POST', body,
      'Renewal submitted for ' + body.year + '. Open Membership approvals to review it.', close)
  }
  return (
    <Dialog className="renewal-dialog" title="Renew membership" onDismiss={close}>
      <h2>Renew membership</h2>
      <strong>{member.firstName} {member.lastName}</strong>
      <p>{member.email} · {member.phone}</p>
      <p>Check ages and family details for the new term. The existing membership stays unchanged.</p>
      <form className="tags-form" onSubmit={submit}>
        <MembershipPlan plan={plan} onChange={setPlan} years={member.renewalYears} />
        <AgeGender person={member} />
        <FamilyMembers enabled={plan === 'family_annual'} initial={member.familyMembers} />
        <MembershipPayment plan={plan} renewal events={upcomingEvents(events.filter((event) => event.published !== 0))} email={email} />
        <label className="wide">Comments (optional)<textarea rows={2} name="comments" maxLength={600} /></label>
        {submitted && error && <p role="alert" className="problem wide">{error}</p>}
        <div className="record-actions wide">
          <button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button>
          <button className="button button-green" disabled={busy}>{busy ? 'Submitting…' : 'Submit renewal'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function MemberActions({ member, save, busy, renew, onReplace }) {
  function reissue() {
    if (confirm('Have you verified this member’s identity? This will invalidate their previous autofill code.')) {
      save('memberships/' + member.id + '/reissue', 'POST', {}, 'Replacement issued.', (result) =>
        onReplace({ ...result, name: member.firstName + ' ' + member.lastName, id: member.id }),
      )
    }
  }
  return (
    <div className="record-actions member-actions">
      {member.renewalYears.length > 0 ? (
        <button className="button button-green" disabled={busy} onClick={renew}>
          <RotateCw size={16} /> Renew membership
        </button>
      ) : member.plan !== 'life' && <p>No later term is open for renewal.</p>}
      <button className="text-link" disabled={busy} onClick={reissue}>Replace autofill code</button>
    </div>
  )
}

export default function MemberDirectory({ items, events, email, error, admin, ...tools }) {
  const [currentYear, setCurrentYear] = useState(localYear)
  const [filters, setFilters] = useState(emptyFilters)
  const [sort, setSort] = useState({ key: 'year', desc: true })
  const [replacement, setReplacement] = useState(null)
  const [expanded, setExpanded] = useState(null)
  const [renewing, setRenewing] = useState(null)
  const [page, setPage] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setCurrentYear(localYear()), 60000)
    return () => clearInterval(timer)
  }, [])
  const rows = useMemo(() => directoryRows(items, currentYear), [items, currentYear])
  const years = [...new Set(rows.map((row) => row.year))].sort((a, b) => b - a)
  const matches = useMemo(() => filterMembers(rows, filters, sort), [rows, filters, sort])
  const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1)
  const start = Math.min(lastPage, page) * pageSize
  const shown = matches.slice(start, start + pageSize)
  function changePage(next) {
    setPage(next)
    setExpanded(null)
  }
  function filter(key, value) {
    setFilters(key ? { ...filters, [key]: value } : emptyFilters)
    changePage(0)
  }
  function order(key) {
    setSort({ key, desc: sort.key === key && !sort.desc })
    changePage(0)
  }
  return (
    <>
      <div className="panel-head">
        <h2>Members <span className="trustee-count" aria-live="polite">{matches.length}</span></h2>
        <div className="record-actions">
          {Object.values(filters).some(Boolean) && (
            <button className="text-link" onClick={() => filter()}>Clear filters</button>
          )}
          {admin && <ExcelDownload title="Download all matching memberships across all pages"
            disabled={tools.busy || !matches.length} createReport={() => memberReport(matches)} />}
        </div>
      </div>
      {replacement && rows.some((m) => m.id === replacement.id) && (
        <div className="replacement">
          <p>Replacement for {replacement.name}. Share the new code privately with the verified member.</p>
          <MemberReceipt memberId={replacement.memberId} />
          <button className="text-link" onClick={() => setReplacement(null)}>Hide code</button>
        </div>
      )}
      <div className="member-filters tags-form">
        <label>Search members
          <span className="directory-search">
            <Search size={17} aria-hidden="true" />
            <input type="search" placeholder="Name, ID, email or phone" value={filters.search}
              onChange={(e) => filter('search', e.target.value)} />
          </span>
        </label>
        <label>Status
          <select value={filters.activity} onChange={(e) => filter('activity', e.target.value)}>
            <option value="">All statuses</option><option>Active</option><option>Inactive</option>
          </select>
        </label>
        <label>Membership year
          <select value={filters.year} onChange={(e) => filter('year', e.target.value)}>
            <option value="">All years</option>
            {years.map((year) => <option key={year}>{year}</option>)}
          </select>
        </label>
        <label>Membership type
          <select value={filters.plan} onChange={(e) => filter('plan', e.target.value)}>
            <option value="">All types</option>
            {Object.entries(planNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        <label className="mobile-sort">Sort by
          <select value={sort.key} onChange={(e) => order(e.target.value)}>
            {columns.map(([key, name]) => <option key={key} value={key}>
              {{ type: 'Type', year: 'Year' }[key] || name}
            </option>)}
          </select>
        </label>
        <button className="mobile-sort button secondary" onClick={() => order(sort.key)}>
          {sort.desc ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
          {sort.desc ? 'Descending' : 'Ascending'}
        </button>
      </div>
      <table className="member-table" aria-label="Memberships">
        <thead><tr>
          {columns.map(([key, label]) => {
            const selected = sort.key === key
            const Icon = !selected ? ArrowUpDown : sort.desc ? ArrowDown : ArrowUp
            return (
              <th key={key} scope="col" aria-sort={selected ? (sort.desc ? 'descending' : 'ascending') : undefined}>
                <button onClick={() => order(key)}>
                  {label}<Icon size={14} aria-hidden="true" />
                </button>
              </th>
            )
          })}
        </tr></thead>
        <tbody>
          {shown.map((m) => {
            const open = expanded === m.id
            const toggle = () => setExpanded(open ? null : m.id)
            return (
              <Fragment key={m.id}>
                <tr className={'member-row' + (open ? ' expanded' : '')} onClick={toggle}>
                  <td>
                    <button aria-expanded={open} aria-controls={open ? 'details-' + m.id : undefined}
                      aria-label={`${m.displayId} · ${open ? 'Hide' : 'Show'} details for ${m.firstName} ${m.lastName}, ${m.year}`}>
                      {open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                      {m.displayId}
                    </button>
                  </td>
                  <td data-label="First Name">{m.firstName}</td>
                  <td data-label="Last Name">{m.lastName}</td>
                  <td data-label="Membership type">{m.type}</td>
                  <td data-label="Membership year">{m.year}</td>
                  <td><span className={'member-status ' + m.activity.toLowerCase()}>{m.activity}</span></td>
                </tr>
                {open && (
                  <tr className="member-expansion" id={'details-' + m.id}>
                    <td colSpan={6}>
                      <MemberDetails member={m} {...tools} />
                      {m.status === 'pending' && <a className="text-link" href="#admin/approvals">View membership approvals →</a>}
                      {tools.write && m.status === 'approved' && (
                        <MemberActions member={m} onReplace={setReplacement} {...tools} renew={() => setRenewing(m)} />
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {!shown.length && <p role="status" className="quiet">{rows.length ? 'No memberships match these filters.' : 'No memberships yet.'}</p>}
      {lastPage > 0 && (
        <div className="member-pages">
          <span>{start + 1}–{start + shown.length} of {matches.length}</span>
          <button className="button secondary" disabled={!start} onClick={() => changePage(page - 1)}>Previous</button>
          <button className="button secondary" disabled={page >= lastPage} onClick={() => changePage(page + 1)}>Next</button>
        </div>
      )}
      {renewing && tools.write && (
        <Renewal member={renewing} close={() => setRenewing(null)} error={error} email={email} events={events} {...tools} />
      )}
    </>
  )
}
