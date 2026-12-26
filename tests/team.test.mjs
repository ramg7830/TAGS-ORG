import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import sharp from 'sharp'
import { getSiteContent } from '../src/content/index.js'
import { initials } from '../src/content/organization.js'

const { committee, trustees } = getSiteContent()

test('founding trustees have unique portrait slots and visible names', () => {
  const ids = new Set()
  for (const person of trustees) {
    assert.match(person.id, /^[a-z0-9]+(-[a-z0-9]+)*$/)
    assert.ok(!ids.has(person.id), 'Duplicate portrait ID ' + person.id)
    ids.add(person.id)
    if (person.name !== null) {
      assert.ok(person.name.trim())
      assert.ok(initials(person.name))
    }
  }
})

test('named committee members lead the founding trustees in committee order', () => {
  const officers = committee.filter(person => person.name)
  assert.deepEqual(trustees.slice(0, officers.length).map(person => person.id), officers.map(person => person.id))
  assert.equal(new Set(committee.map(person => person.id)).size, committee.length)
  for (const officer of committee) {
    assert.ok(officer.role?.trim())
    if (officer.name === null) continue
    const matches = trustees.filter(person => person.id === officer.id)
    assert.equal(matches.length, 1)
    assert.equal(matches[0].name, officer.name)
  }
})

test('monograms use the first and last name, including for names with middle initials', () => {
  assert.equal(initials('Nand K. Rai'), 'NR')
  assert.equal(initials('  Vinay Kanth Rao  '), 'VR')
  assert.equal(initials('Kavitha'), 'K')
  assert.equal(initials(null), '')
})

test('local portraits match one member each and use supported image extensions', async () => {
  const ids = new Set(trustees.map(person => person.id))
  const files = await readdir('src/portraits')
  for (const file of files) {
    if (file.startsWith('.') || file === 'README.md') continue
    assert.match(file, /\.(jpg|jpeg|png|webp|avif)$/)
    assert.ok(ids.delete(file.split('.')[0]), 'Unassigned or duplicate portrait: ' + file)
    const { width, height } = await sharp('src/portraits/' + file).metadata()
    assert.ok(width && height, 'Cannot read portrait ' + file)
  }
})
