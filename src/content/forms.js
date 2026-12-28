export const forms = {
  memberships: { path: '/membership', title: 'Membership registration' },
  volunteers: { path: '/volunteer', title: 'Volunteer with us' },
  rsvps: { path: '/rsvp', title: 'Event RSVP' },
  pledges: { path: '/contribute', title: 'Make a contribution' },
}

export function formKind(pathname) {
  const path = pathname.replace(/\/$/, '')
  return Object.keys(forms).find((kind) => forms[kind].path === path)
}
