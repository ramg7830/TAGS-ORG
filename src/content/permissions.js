export const actions = ['READ', 'WRITE', 'DELETE']
export const signupFeatures = ['rsvps', 'volunteers']
export const rosterFeatures = [...signupFeatures, 'pledges']
export const features = {
  members: 'Members',
  events: 'Events',
  rsvps: 'Event RSVPs',
  volunteers: 'Volunteers',
  pledges: 'Contributions',
  committee: 'Executives Committee',
  trustees: 'Trustees',
}
export const allPermissions = Object.fromEntries(Object.keys(features).map((key) => [key, actions]))
export function allowed(permissions, feature, action = 'READ') {
  return permissions[feature]?.includes(action) === true
}
