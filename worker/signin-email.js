import { digest, emailOf, hex, requireThat } from './common.js'

// Keep the plaintext key inside this request. Never put it into the membership queue.
export async function emailSignInKey(env, recipient, { preview, replacement = false }) {
  requireThat(env.RESEND_API_KEY, 'Sign-in email is unavailable. Configure Resend and try again.', 503)
  const email = emailOf(recipient)
  const key = hex(crypto.getRandomValues(new Uint8Array(32)))
  const hash = 'key-v1:' + hex(await digest(key))
  const signIn = preview
    ? 'Open Admin login in your local TAGS preview. This key works only in that preview.'
    : 'Sign in at https://telanganastl.org/#admin'
  const subject =
    (preview ? '[Local preview] ' : '') +
    (replacement ? 'Your replacement TAGS sign-in key' : 'Your TAGS sign-in key')
  const text = [
    replacement
      ? 'A TAGS administrator requested a new sign-in key for your account. Use this key in place of the previous one.'
      : 'A TAGS administrator created your staff sign-in.',
    signIn,
    `Use ${email} as your sign-in email. Copy the following key into the Sign-in key field.`,
    key,
    'Save this key in a password manager. Keep it private and do not forward this email.',
    'If you did not expect this message, contact tags.stl@gmail.com in a separate email without including the key.',
  ].join('\n\n')
  let accepted = false
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'TAGS <membership@telanganastl.org>', to: [email], subject, text }),
      signal: AbortSignal.timeout(8000),
      redirect: 'manual',
    })
    if (response.ok) {
      const { id } = await response.json()
      accepted = typeof id === 'string' && id.trim().length > 0
    }
  } catch {
    // Provider error details may contain message content.
  }
  requireThat(
    accepted,
    replacement
      ? 'Could not confirm the email. The current key still works. Please try again.'
      : 'Could not confirm the email. No sign-in was created. Check the address and try again.',
    502,
  )
  return hash
}
