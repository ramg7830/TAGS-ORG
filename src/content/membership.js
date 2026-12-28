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

export const approvalReason = 'Amount Received'
export const declineReasonLimit = 500

export function validDeclineReason(value) {
  return (
    typeof value === 'string' &&
    value.length <= declineReasonLimit &&
    /[^\s\p{Cc}\p{Cf}]/u.test(value) &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)
  )
}

export function receiptTime(seconds) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    dateStyle: 'medium',
    timeStyle: 'long',
  }).format(new Date(seconds * 1000))
}
