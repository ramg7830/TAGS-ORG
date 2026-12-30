import { lookupDetail } from './memberLookup.js'
import { isActiveTerm } from './directory.js'
import { stLouisDate } from './events.js'

const name = (value) => (value || '').trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase()

function identifiers(contact) {
  const phone = lookupDetail(contact.phone || '')
  return {
    first: name(contact.firstName),
    last: name(contact.lastName),
    email: (contact.email || '').trim().toLowerCase(),
    phone: phone?.type === 'phone' ? phone.value : '',
  }
}

// A member can have several approved years, all sharing a single card.
export function signupMembers(memberships, currentYear = Number(stLouisDate().slice(0, 4))) {
  const cards = new Map()
  for (const row of memberships) {
    if (row.status !== 'approved' || !row.memberRef) continue
    const { firstName, lastName, email, phone, memberRef } = row
    if (!cards.has(memberRef)) {
      cards.set(memberRef, { firstName, lastName, email, phone, memberRef, keys: identifiers(row), memberStatus: 'Inactive' })
    }
    if (isActiveTerm(row, currentYear)) cards.get(memberRef).memberStatus = 'Active'
  }
  return [...cards.values()]
}

export function memberSuggestions(cards, contact, selectedRef) {
  const input = identifiers(contact)
  const suggestions = []
  const exact = []
  for (const card of cards) {
    const { keys } = card
    const sameName = input.first && input.last && input.first === keys.first && input.last === keys.last
    const sameEmail = input.email && input.email === keys.email
    const samePhone = input.phone && input.phone === keys.phone
    if (sameName && sameEmail && samePhone) exact.push(card)
    else if (sameName || sameEmail || samePhone) suggestions.push(card)
  }
  const linked = exact.length === 1 ? exact[0] : exact.find((card) => card.memberRef === selectedRef)
  return { linked, choices: exact.length ? exact : suggestions, ambiguous: exact.length > 1 && !linked }
}
