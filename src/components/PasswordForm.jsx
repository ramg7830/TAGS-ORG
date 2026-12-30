import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { api } from '../api'
import { minPasswordLength, passwordError, passwordHint } from '../login'

const screens = {
  login: ['Admin sign in', 'Sign in', 'For TAGS administrators and authorized staff. Existing sign-in keys still work as passwords.'],
  forgot: ['Forgot password?', 'Email reset link', 'Enter your sign-in email to request a password reset link.'],
  setup: ['Set your password', 'Set password', 'Use the temporary password from your welcome email. It expires after 24 hours.'],
  reset: ['Reset password', 'Reset password', 'Choose a new password for the account that received this link.'],
  change: ['Change password', 'Change password', 'Enter your current password. Saving a new password signs you out on all devices.'],
}

export default function PasswordForm({ entry, profile, onLogin, onChanged, onCancel, onExpired }) {
  const [mode, setMode] = useState(entry.mode)
  const [email, setEmail] = useState(profile?.email || '')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [title, action, description] = screens[mode]
  const choosing = ['setup', 'change', 'reset'].includes(mode)
  function show(next, message = '') {
    setError('')
    setNotice(message)
    setMode(next)
  }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const { key, newPassword, confirmPassword } = Object.fromEntries(new FormData(form))
    setNotice('')
    setError('')
    if (choosing) {
      const issue = passwordError(newPassword)
      if (issue) return setError(issue)
      if (newPassword !== confirmPassword) return setError('The new passwords do not match.')
    }
    setBusy(true)
    try {
      if (mode === 'forgot') {
        await api('password/forgot', 'POST', { email })
        show('login', 'If this account is eligible, check your inbox for a reset link. It expires in 30 minutes.')
      } else if (mode === 'login') {
        const result = await api('login', 'POST', { email, key })
        if (result.mustChangePassword) {
          // Keep the entered temporary password in the same field for setup.
          show('setup')
        } else {
          onLogin(await api('admin/dashboard'))
        }
      } else {
        const path = mode === 'change' ? 'admin/password' : 'password/' + mode
        await api(path, 'POST', {
          email: mode === 'reset' ? '' : email,
          key: mode === 'reset' ? entry.token : key,
          newPassword,
        })
        form.reset()
        onChanged()
        if (mode !== 'change') show('login', 'Password saved. Sign in with your new password.')
      }
    } catch (e) {
      if (mode === 'change' && e.status === 401) onExpired()
      else setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="sign-in">
      <KeyRound size={30} aria-hidden="true" />
      <h1>{title}</h1>
      <p>{description}</p>
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="problem" role="alert">{error}</p>}
      <form className="tags-form" onSubmit={submit}>
        {mode !== 'reset' && (
          <label className="wide">
            Sign-in email
            <input type="email" required name="email" autoComplete="username" value={email}
              readOnly={mode === 'change'} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {mode !== 'forgot' && mode !== 'reset' && (
          <label className="wide">
            {mode === 'setup' ? 'Temporary password' : mode === 'change' ? 'Current password' : 'Password'}
            <input type="password" required name="key" maxLength={128} autoComplete="current-password" />
          </label>
        )}
        {choosing && (
          <>
            <label className="wide">
              New password
              <input type="password" required name="newPassword" minLength={minPasswordLength} maxLength={128}
                autoComplete="new-password" aria-describedby="password-hint" />
              <small id="password-hint">{passwordHint}</small>
            </label>
            <label className="wide">
              Confirm new password
              <input type="password" required name="confirmPassword" minLength={minPasswordLength} maxLength={128}
                autoComplete="new-password" />
            </label>
          </>
        )}
        <button className="button button-green wide" disabled={busy}>{busy ? 'Please wait…' : action}</button>
        {mode === 'change' ? (
          <button type="button" className="text-link wide" disabled={busy} onClick={onCancel}>Cancel</button>
        ) : (
          <div className="wide record-actions">
            {mode !== 'login' && (
              <button type="button" className="text-link" disabled={busy} onClick={() => show('login')}>
                Back to sign in
              </button>
            )}
            {mode !== 'forgot' && (
              <button type="button" className="text-link" disabled={busy} onClick={() => show('forgot')}>
                {mode === 'reset' ? 'Request another link' : 'Forgot password?'}
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  )
}
