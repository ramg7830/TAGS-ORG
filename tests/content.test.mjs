import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { getSiteContent, emailLink } from '../src/content/index.js'
import { stLouisDate, isEventDate, upcomingEvents, adminEventsByYear, eventDateLabel } from '../src/content/events.js'

const data = getSiteContent()

test('St. Louis dates cross midnight in the correct season', () => {
  assert.equal(stLouisDate(new Date('2024-01-01T05:59:59Z')), '2023-12-31')
  assert.equal(stLouisDate(new Date('2024-01-01T06:00:00Z')), '2024-01-01')
  assert.equal(stLouisDate(new Date('2024-07-01T04:59:59Z')), '2024-06-30')
  assert.equal(stLouisDate(new Date('2024-07-01T05:00:00Z')), '2024-07-01')
  assert.equal(eventDateLabel('2024-03-10'), 'Sunday, March 10, 2024')
})

test('events are ordered, retain today, and ignore past, missing or invalid dates', () => {
  const now = new Date('2024-02-29T17:30:00Z')
  const entries = ['2024-04-01', '2024-02-28', '2024-02-29', undefined, '2024-02-30',
    '2024-15-01', '2024-2-29', 'TBD', '2024-03-01'].map(date => ({ date }))
  const before = entries.slice()
  assert.deepEqual(upcomingEvents(entries, now).map(event => event.date),
    ['2024-02-29', '2024-03-01', '2024-04-01'])
  assert.deepEqual(entries, before)
  assert.deepEqual(upcomingEvents([], now), [])
  assert.equal(isEventDate('2023-02-29'), false)
  assert.equal(isEventDate('2024-02-29'), true)
})

test('admin events keep every year and date newest first without changing the signups list', () => {
  const draft = { id: 1, date: '2025-01-01', published: false }
  const past = { id: 2, date: '2024-12-31', published: true }
  const fall = { id: 3, date: '2025-10-04', published: true }
  const sameDay = { id: 4, date: '2025-10-04', published: false }
  const future = { id: 5, date: '2099-01-01', published: true }
  const entries = Object.freeze([draft, past, fall, future, sameDay])
  assert.deepEqual(adminEventsByYear(entries), [
    ['2099', [future]],
    ['2025', [fall, sameDay, draft]],
    ['2024', [past]],
  ])
  assert.deepEqual(adminEventsByYear([]), [])
})

test('the local event list uses complete, unambiguous dates and unique IDs', () => {
  assert.equal(new Set(data.events.map(event => event.id)).size, data.events.length)
  for (const event of data.events) {
    assert.ok(event.id && event.title?.trim() && isEventDate(event.date), event.title)
  }
})

test('all photo collections resolve, with titles, alt text and source credits', () => {
  for (const collection of [data.images, data.slides, data.gallery]) {
    assert.ok(collection.length)
    assert.equal(new Set(collection.map(photo => photo.id)).size, collection.length)
  }
  for (const image of data.images) {
    assert.ok(image.title && image.category && image.alt?.trim() && image.credit.author, image.id)
    if (image.credit.source) assert.equal(new URL(image.credit.source).protocol, 'https:')
    if (image.credit.license) assert.equal(new URL(image.credit.licenseUrl).protocol, 'https:')
  }
  for (const slide of data.slides) assert.ok(slide.description, slide.id)
  for (const story of [...data.festivals, ...data.culture]) assert.ok(story.photo.src && story.text)
})

test('email actions encode the subject, and the no-script address matches', async () => {
  const { email } = data.organization
  assert.match(email, /^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/)
  assert.equal(emailLink(email), 'mailto:' + email)
  const subject = 'Family & friends + స్నేహం?'
  const url = new URL(emailLink(email, subject))
  assert.equal(url.pathname, email)
  assert.equal(url.protocol, 'mailto:')
  assert.deepEqual([...url.searchParams], [['subject', subject]])
  assert.ok(data.membership.subject)
  assert.ok((await readFile('index.html', 'utf8')).includes(emailLink(email)))
})
