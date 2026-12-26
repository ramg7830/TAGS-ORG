export const plans = { family_annual: 'Family Annual', single_annual: 'Single Annual' }
export const duesCents = { family_annual: 5000, single_annual: 2500 }
export const zelleRecipient = 'tags.stl@gmail.com'

export function formatDues(cents) {
  return (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 ? 2 : 0,
  })
}

export const genders = ['Female', 'Male', 'Non-binary', 'Other', 'Prefer not to say']
export const maxAge = 125
export const householdLimit = 4
