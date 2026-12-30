import { test } from 'node:test'
import assert from 'node:assert/strict'
import writeExcelFile from 'write-excel-file/browser'
import { directoryRows, filterMembers } from '../src/content/directory.js'
import { memberReport, rsvpReport } from '../src/content/reports.js'

async function checkWorkbook({ fileName, data, options }) {
  assert.match(fileName, /\.xlsx$/)
  const bytes = await writeExcelFile(data, options).toArrayBuffer()
  assert.equal(Buffer.from(bytes).toString('hex', 0, 4), '504b0304')
  assert.equal(options.stickyRowsCount, 1)
  assert.deepEqual(options.autoFilter.to, { row: data.length, column: data[0].length })
}

test('Members report keeps all sorted matches across pages and only exports directory and contact fields', async () => {
  const items = Array.from({ length: 25 }, (_, id) => ({
    id, userId: id, firstName: 'Anu', lastName: 'Rao', memberRef: 'TAGS-' + id, status: 'approved',
    year: 2025, plan: 'family_annual', phone: '0123456789', transactionId: 'private',
  }))
  const rows = directoryRows([...items, { ...items[0], year: 2026 }, { ...items[1], status: 'cancelled' }], 2026)
  const latest = memberReport(filterMembers(rows, { search: '', year: '' }, { key: 'year', desc: true }))
  assert.deepEqual(latest.data.filter((r) => r[0] === 'TAGS-0').map((r) => r[4]), [2026])
  const all = memberReport(filterMembers(rows, { search: '', year: 'all' }, { key: 'year', desc: true }))
  assert.deepEqual(all.data.filter((r) => r[0] === 'TAGS-0').map((r) => r.slice(4, 7)),
    [[2026, 'Active', 'Approved'], [2025, 'Historical', 'Approved']])
  const matches = filterMembers(rows, { year: '2025', search: '' }, { key: 'year', desc: true })
  const report = memberReport(matches)
  assert.equal(report.data.length, 26)
  assert.deepEqual(report.data[1], ['TAGS-24', 'Anu', 'Rao', 'Family Annual', 2025, 'Inactive', 'Approved', null, '0123456789'])
  assert.equal(report.data.at(-1)[0], 'TAGS-0')
  assert.equal(report.data.at(-1)[5], 'Historical')
  assert.doesNotMatch(JSON.stringify(report), /private/)
  await checkWorkbook(report)
})

test('Member ID stays visible on a pending renewal and reads Pending only for a new applicant', () => {
  const rows = directoryRows([
    { userId: 1, year: 2025, status: 'approved', memberRef: 'TAGS-2025-AR1000' },
    { userId: 1, year: 2026, status: 'pending', memberRef: 'TAGS-2025-AR1000' },
    { userId: 2, year: 2026, status: 'pending', memberRef: null },
  ], 2026)
  assert.deepEqual(memberReport(rows).data.slice(1).map((row) => row[0]),
    ['TAGS-2025-AR1000', 'TAGS-2025-AR1000', 'Pending'])
  assert.deepEqual(memberReport(rows).data.slice(1).map((row) => row[5]), ['Inactive', 'Pending', 'Pending'])
})

test('RSVP report includes event, member status, numeric attendance and literal comments without edit keys', async () => {
  const event = { id: 7, title: 'Festival & Picnic', date: '2027-02-20' }
  const report = rsvpReport(event, [
    { member_id: 'TAGS-1', memberStatus: 'Active', attendee_count: 4, bringing_bathukamma: 0,
      comments: '=1+2', signupKey: 'private' },
    { member_id: null, attendee_count: 1 },
  ])
  assert.deepEqual(report.data[1], [event.title, event.date, null, null, 'TAGS-1', 'Active', null, null, 4, 'No',
    { value: '=1+2', wrap: true }])
  assert.equal(report.data[2][5], 'Guest')
  assert.equal(report.data[2][9], null)
  assert.doesNotMatch(JSON.stringify(report), /private/)
  await checkWorkbook(report)
})
