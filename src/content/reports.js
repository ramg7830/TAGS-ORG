import { stLouisDate } from './events.js'

function report(sheet, fileName, columns, rows) {
  const headers = columns.map(([value]) => ({
    value, backgroundColor: '#15583E', textColor: '#FFFFFF', fontWeight: 'bold',
  }))
  return {
    fileName,
    options: {
      sheet,
      columns: columns.map(([, width]) => ({ width })),
      stickyRowsCount: 1,
      autoFilter: { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: columns.length } },
    },
    // Use literal cells for contact details and comments, even if they start with "=".
    data: [headers, ...rows.map((row) => columns.map(([, , read]) => read(row) ?? null))],
  }
}

export function memberReport(rows) {
  return report('Members', `TAGS-Members-${stLouisDate()}.xlsx`, [
    ['Member ID', 24, (m) => m.displayId],
    ['First Name', 22, (m) => m.firstName],
    ['Last Name', 22, (m) => m.lastName],
    ['Membership type', 24, (m) => m.type],
    ['Membership year', 22, (m) => m.year],
    ['Record status', 21, (m) => m.activity],
    ['Application', 18, (m) => m.status === 'approved' ? 'Approved' : 'Pending'],
    ['Email', 36, (m) => m.email],
    ['Phone', 22, (m) => m.phone],
  ], rows)
}

export function rsvpReport(event, rows) {
  return report('RSVPs', `TAGS-RSVPs-${event.date}-event-${event.id}.xlsx`, [
    ['Event', 32, () => event.title],
    ['Event date', 18, () => event.date],
    ['First Name', 22, (r) => r.first_name],
    ['Last Name', 22, (r) => r.last_name],
    ['Member ID', 24, (r) => r.member_id],
    ['Member status', 21, (r) => r.member_id ? r.memberStatus : 'Guest'],
    ['Email', 36, (r) => r.email],
    ['Phone', 22, (r) => r.phone],
    ['Attendees', 16, (r) => r.attendee_count],
    ['Bringing Bathukamma', 27, (r) => r.bringing_bathukamma == null ? null : r.bringing_bathukamma ? 'Yes' : 'No'],
    ['Comments', 48, (r) => r.comments && { value: r.comments, wrap: true }],
  ], rows)
}
