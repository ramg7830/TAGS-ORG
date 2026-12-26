import { duesCents, formatDues, plans } from './membership.js'

export const organization = {
  name: 'Telangana Association of Greater St. Louis',
  shortName: 'TAGS',
  location: 'Greater St. Louis, Missouri',
  email: 'tags.stl@gmail.com',
  logo: '/media/tags-logo.webp',
  // Add only verified accounts, in the form { name, url }.
  socials: [],
  introduction: 'is a nonprofit that brings families together to celebrate Telangana’s festivals, speak Telugu and share our traditions with the next generation.',
  invitation: 'New to St. Louis or curious about Telangana? You’re welcome here.',
}

// Transcribed from the supplied team graphic. Confirm this roster with TAGS before publishing.
// A photo in src/portraits/ with the same ID is used automatically, e.g. sharath-rao.jpg.
export const committee = [
  { id: 'sharath-rao', role: 'President', name: 'Sharath Rao' },
  { id: 'rakesh-mora', role: 'Vice President', name: 'Rakesh Mora' },
  { id: 'vinay-bele', role: 'Secretary', name: 'Vinay Bele' },
  { id: 'rameshwar-gudimalla', role: 'Treasurer', name: 'Rameshwar Gudimalla' },
  { id: 'sridhar-nadhikudi', role: 'Parliamentarian', name: 'Sridhar Nadhikudi' },
  { id: 'kavitha-palle', role: 'Cultural Committee Chair', name: 'Kavitha Palle' },
]

export const trustees = [
  ...committee.filter(person => person.name),
  { id: 'venkat-chintal', name: 'Venkat Chintal' },
  { id: 'srinivas-sade', name: 'Srinivas Sade' },
  { id: 'praveen-chinta', name: 'Praveen Chinta' },
  { id: 'praveen-singirikonda', name: 'Praveen Singirikonda' },
  { id: 'naveen-chepuri', name: 'Naveen Chepuri' },
  { id: 'nand-rai', name: 'Nand K. Rai' },
  { id: 'vinay-kantha-rao', name: 'Vinay Kanth Rao' },
]

export function initials(name) {
  if (!name?.trim()) return ''
  const parts = name.trim().split(/\s+/)
  return (parts[0][0] + (parts.length > 1 ? parts.at(-1)[0] : '')).toUpperCase()
}

// Only approved rates and benefits belong in these fields.
export const membership = {
  title: 'Membership',
  description: 'Choose Single Annual for yourself or Family Annual for up to four people, including you. Pay by Zelle and enter your transaction ID when you register.',
  rate: Object.entries(plans).map(([key, name]) => `${name} · ${formatDues(duesCents[key])}`).join('   /   '),
  benefits: [],
  subject: 'TAGS membership inquiry',
}
