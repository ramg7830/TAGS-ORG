// Publish only confirmed local gatherings. A festival season is never an event date.
// Each entry takes { id, title, date: 'YYYY-MM-DD', time?, venue?, details? }.
// Store the date as a St. Louis calendar date. The README explains optional fields.
export const events = []

export function stLouisDate(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

export function isEventDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
}

export function upcomingEvents(entries, now) {
  const today = stLouisDate(now)
  return entries
    .filter(event => isEventDate(event.date) && event.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
}

export function adminEventsByYear(entries) {
  const years = new Map()
  for (const event of [...entries].sort((a, b) => b.date.localeCompare(a.date))) {
    const year = event.date.slice(0, 4)
    if (!years.has(year)) years.set(year, [])
    years.get(year).push(event)
  }
  return [...years]
}

export function eventDateLabel(date) {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'full', timeZone: 'UTC',
  }).format(new Date(date + 'T00:00:00Z'))
}
