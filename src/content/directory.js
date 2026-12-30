import { plans } from './membership.js'

export const planNames = { ...plans, life: 'Life membership' }

export const columns = [
  ['displayId', 'Member ID'],
  ['firstName', 'First Name'],
  ['lastName', 'Last Name'],
  ['type', 'Membership type'],
  ['year', 'Membership year'],
  ['activity', 'Status'],
]

export function isActiveTerm(m, currentYear) {
  return m.status === 'approved' && (m.plan === 'life' || m.year >= currentYear)
}

export function directoryRows(items, currentYear) {
  const visible = items.filter((m) => m.status !== 'cancelled')
  const occupied = new Map()
  for (const m of visible) {
    if (m.plan === 'life') continue
    if (!occupied.has(m.userId)) occupied.set(m.userId, new Set())
    occupied.get(m.userId).add(m.year)
  }
  return visible.map((m) => {
    const approved = m.status === 'approved'
    const active = isActiveTerm(m, currentYear)
    const renewalYears = approved && m.plan !== 'life'
      ? [currentYear, currentYear + 1].filter((year) => year > m.year && !occupied.get(m.userId).has(year))
      : []
    return {
      ...m,
      displayId: active && m.memberRef ? m.memberRef : 'Pending',
      activity: active ? 'Active' : 'Inactive',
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
    if (year && row.year !== Number(year)) return false
    if (plan && row.plan !== plan) return false
    const text = [row.displayId, row.memberRef, row.firstName, row.lastName, row.email, row.phone,
      row.type, row.year, row.activity, row.status,
      '#' + row.id, row.cashReceipt, row.transactionId].join(' ').toLowerCase()
    return words.every((word) => {
      if (word === 'active' || word === 'inactive') return row.activity.toLowerCase() === word
      if (word === 'pending') return row.status === 'pending'
      return text.includes(word)
    })
  }).sort((a, b) => {
    const order = compare.compare(a[sort.key], b[sort.key])
    return (sort.desc ? -order : order) || b.id - a.id
  })
}
