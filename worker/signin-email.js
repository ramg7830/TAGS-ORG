import { digest, emailOf, hex, requireThat } from './common.js'

async function send(env, email, subject, text, failure) {
  requireThat(env.RESEND_API_KEY, 'Sign-in email is unavailable. Configure Resend and try again.', 503)
  let accepted = false
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'TAGS <membership@telanganastl.org>',
        to: [emailOf(email)],
        subject: (env.LOCAL_LOGIN === '1' ? '[Local preview] ' : '') + subject,
        text,
      }),
      signal: AbortSignal.timeout(8000),
      redirect: 'manual',
    })
    if (response.ok) {
      const { id } = await response.json()
      accepted = typeof id === 'string' && id.trim().length > 0
    }
  } catch {
    // Provider errors may contain the message. Never log them.
  }
  requireThat(accepted, failure, 502)
}

// Do not use a client-supplied host, email link or preview flag.
function portal(env) {
  return env.LOCAL_LOGIN === '1' ? 'http://localhost:8787/#admin' : 'https://telanganastl.org/#admin'
}

export async function emailTemporaryPassword(env, email, replacement = false) {
  const [number, ...random] = crypto.getRandomValues(new Uint8Array(17))
  const password = number + '-' + hex(random)
  const text = [
    replacement
      ? 'A TAGS administrator requested a replacement temporary password for your account.'
      : 'A TAGS administrator created your staff sign-in.',
    'Sign-in email: ' + email,
    'Temporary password (expires in 24 hours):',
    password,
    'Set your own password before opening the dashboard. Enter your email and temporary password here:',
    portal(env) + '/setup',
    'If your temporary password expires, use Forgot password? on the sign-in page.',
    'Keep this email private. If you did not expect it, contact tags.stl@gmail.com separately.',
  ].join('\n\n')
  await send(env, email, 'Your temporary TAGS password', text, replacement
    ? 'Could not confirm the email. The current password still works. Please try again.'
    : 'Could not confirm the email. No sign-in was created. Check the address and try again.')
  const expires = Math.floor(Date.now() / 1000) + 86400
  return 'temporary-v1:' + expires + ':' + hex(await digest(password))
}

export function emailResetLink(env, email, token) {
  const text = [
    'Someone requested a password reset for your TAGS sign-in.',
    'Choose a new password using this single-use link within 30 minutes:',
    portal(env) + '/reset/' + token,
    'If you did not request this, ignore this email. Your password has not changed.',
  ].join('\n\n')
  return send(env, email, 'Reset your TAGS password', text, 'Could not send the password reset email.')
}
