import { forms } from './forms.js'
import { organization } from './organization.js'

// The confirmation dialog and the Worker render the same fixed message.
export function renewalReminder(year, localPreview, invite) {
  const origin = localPreview ? 'http://localhost:8787' : 'https://telanganastl.org'
  return {
    subject: (localPreview ? '[Local preview] ' : '') + `Renew your TAGS membership for ${year}`,
    text: [
      'Thank you for being part of the TAGS community!',
      `Use your personal link below to renew for ${year}. Enter the Member ID from your approval email to load your contact details. We’ve selected ${year} for you.`,
      origin + forms.renewals.path + '?year=' + year + (invite ? '#invite=' + invite : ''),
      'Keep this link private. It expires after 14 days or when the renewal year closes.',
      'If your contact details have changed or you need help renewing, please reply to this email. If you’ve already applied, no further action is needed.',
      organization.name + '\n' + organization.email,
    ].join('\n\n'),
  }
}
