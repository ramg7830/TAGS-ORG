import { plans } from './membership.js'

export const planNames = { ...plans, life: 'Life membership' }

export const columns = [
  ['displayId', 'Member ID'],
  ['firstName', 'First Name'],
  ['lastName', 'Last Name'],
  ['type', 'Membership type'],
  ['year', 'Membership year'],
  ['activity', 'Record status'],
]

export function isActiveTerm(m, currentYear) {
  return m.status === 'approved' && (m.plan === 'life' || m.year >= currentYear)
}

export function directoryRows(items, currentYear) {
  const visible = items.filter((m) => m.status !== 'cancelled')
  // Pick one approved record per member before filtering. Viewing an earlier
  // year must never promote a historical record to Active.
  const activeUsers = new Set()
  const latestApproved = new Map()
  const occupied = new Map()
  for (const m of visible) {
    if (isActiveTerm(m, currentYear)) activeUsers.add(m.userId)
    if (m.status === 'approved') {
      const latest = latestApproved.get(m.userId)
      if (!latest || m.year > latest.year || (m.year === latest.year && m.id > latest.id)) {
        latestApproved.set(m.userId, m)
      }
    }
    if (m.plan === 'life') continue
    if (!occupied.has(m.userId)) occupied.set(m.userId, new Set())
    occupied.get(m.userId).add(m.year)
  }
  return visible.map((m) => {
    const approved = m.status === 'approved'
    const previousTerm = approved && latestApproved.get(m.userId) !== m
    let activity = activeUsers.has(m.userId) ? 'Active' : 'Inactive'
    if (previousTerm) activity = 'Historical'
    if (!approved) activity = 'Pending'
    const renewalYears = approved && m.plan !== 'life'
      ? [currentYear, currentYear + 1].filter((year) => year > m.year && !occupied.get(m.userId).has(year))
      : []
    return {
      ...m,
      previousTerm,
      displayId: m.memberRef || (m.status === 'pending' ? 'Pending' : '—'),
      activity,
      type: planNames[m.plan],
      renewalYears,
    }
  })
}

const compare = new Intl.Collator('en-US', { numeric: true, sensitivity: 'base' })

export function filterMembers(rows, { search, activity, year, plan }, sort) {
  const words = search.trim().toLowerCase().split(/\s+/)
  return rows.filter((row) => {
    if (activity && row.activity !== activity) return false
    // Default to the latest approval plus pending applications. Only show
    // earlier approvals when the administrator explicitly requests history.
    if (!year && row.previousTerm) return false
    if (year && year !== 'all' && row.year !== Number(year)) return false
    if (plan && row.plan !== plan) return false
    const text = [row.displayId, row.firstName, row.lastName, row.email, row.phone,
      row.type, row.year, row.activity, row.status,
      '#' + row.id, row.cashReceipt, row.transactionId].join(' ').toLowerCase()
    return words.every((word) => {
      if (['active', 'inactive', 'historical', 'pending'].includes(word)) return row.activity.toLowerCase() === word
      return text.includes(word)
    })
  }).sort((a, b) => {
    const order = compare.compare(a[sort.key], b[sort.key])
    return (sort.desc ? -order : order) || b.id - a.id
  })
}
