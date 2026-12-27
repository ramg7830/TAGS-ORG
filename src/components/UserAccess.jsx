import { useEffect, useState } from 'react'
import { ShieldCheck, UserPlus } from 'lucide-react'
import { actions, features, allowed } from '../content/permissions'
import { Portrait } from './Team'
import { api } from '../api'

function GrantTable({ value, change, busy }) {
  function toggle(feature, action) {
    const next = { ...value }
    const selected = actions.filter((a) => allowed(value, feature, a) !== (a === action))
    if (selected.length) next[feature] = selected
    else delete next[feature]
    change(next)
  }
  return (
    <>
      <table className="grants">
        <caption>Feature permissions</caption>
        <thead>
          <tr>
            <th scope="col">Feature</th>
            {actions.map((a) => (
              <th scope="col" key={a}>
                {a}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Object.entries(features).map(([feature, label]) => (
            <tr key={feature}>
              <th scope="row">{label}</th>
              {actions.map((a) => (
                <td key={a}>
                  <input
                    type="checkbox"
                    aria-label={label + ' ' + a}
                    checked={allowed(value, feature, a)}
                    disabled={busy}
                    onChange={() => toggle(feature, a)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="access-hint">
        Select all three for full access to a feature. Leave a row blank for no access. WRITE alone keeps
        private lists hidden.
      </p>
      <p className="access-hint">
        Signups currently support READ only. DELETE applies to trustees, photos and committee seats.
      </p>
      <details className="access-help">
        <summary>What can each permission do?</summary>
        <p>
          READ shows records. WRITE allows changes, such as adding events, reviewing a known application or
          assigning officers. Viewing existing records to edit them requires READ too.
        </p>
        <p>
          DELETE allows removing trustees, photos and committee assignments. Removing an officer from Trustees
          also requires committee DELETE.
        </p>
        <p>
          RSVPs, Volunteers and Contributions currently have viewing tools only. Permissions apply only where
          an action exists. Public forms stay open to everyone.
        </p>
      </details>
    </>
  )
}

function TrusteeOptions({ trustees }) {
  return trustees.map((t) => (
    <option value={t.id} key={t.id}>
      {t.name}
      {!t.photo ? ' (no photo)' : ''}
    </option>
  ))
}

function AccountPortrait({ account, trustees, save, busy }) {
  const original = account.trusteeId || ''
  const [selected, setSelected] = useState(original)
  const trustee = trustees.find((t) => t.id === selected)
  return (
    <form
      className="account-portrait"
      onSubmit={(e) => {
        e.preventDefault()
        save(
          'access/' + account.id + '/photo',
          'PUT',
          { trusteeId: selected || null },
          'Profile photo updated.',
        )
      }}
    >
      <Portrait member={{ photo: trustee?.photo }} />
      <label>
        Header photo
        <select
          aria-label={'Header photo for ' + account.email}
          value={selected}
          disabled={busy}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Profile icon</option>
          {selected && !trustee && (
            <option value={selected} disabled>
              Inactive trustee
            </option>
          )}
          <TrusteeOptions trustees={trustees} />
        </select>
      </label>
      {original !== selected && (
        <button className="button secondary" disabled={busy}>
          Save photo link
        </button>
      )}
    </form>
  )
}

export default function UserAccess({ save, busy, version, onExpired, trustees, emailConfigured }) {
  // Wrangler can rewrite the Worker host to the production domain in a local preview.
  const localPreview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  const [accounts, setAccounts] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const [grants, setGrants] = useState({})
  useEffect(() => {
    let active = true
    setError('')
    api('admin/access')
      .then((d) => {
        if (active) setAccounts(d.accounts)
      })
      .catch((e) => {
        if (!active) return
        if (e.status === 401) onExpired()
        else setError(e.message)
      })
    return () => {
      active = false
    }
  }, [version])
  function edit(account) {
    setGrants(account.permissions || {})
    setEditing(account)
  }
  function submit(e) {
    e.preventDefault()
    if (editing.id) {
      if (
        !Object.keys(grants).length &&
        !confirm('Revoke all access for ' + editing.email + ' and end their sessions?')
      )
        return
      save(
        'access/' + editing.id,
        'PUT',
        { revision: editing.revision, permissions: grants },
        'Access saved. This user must sign in again.',
        () => setEditing(null),
      )
    } else {
      const body = Object.fromEntries(new FormData(e.currentTarget))
      if (!body.trusteeId) delete body.trusteeId
      save(
        'access',
        'POST',
        { ...body, permissions: grants, localPreview },
        `Account created. Sign-in email accepted for delivery to ${body.email.trim()}.`,
        () => setEditing(null),
      )
    }
  }
  function rotate(account) {
    if (
      confirm(
        `Email a new sign-in key to ${account.email}? Once the email provider accepts the message, the old key and existing sessions will stop working.`,
      )
    )
      save(
        'access/' + account.id + '/key',
        'POST',
        { revision: account.revision, localPreview },
        `Key replaced. Sign-in email accepted for delivery to ${account.email}.`,
      )
  }
  if (editing)
    return (
      <>
        <h2>{editing.id ? 'Edit access' : 'Add user'}</h2>
        {editing.id ? (
          <p>
            {editing.firstName} {editing.lastName} · {editing.email}
          </p>
        ) : (
          <p>
            Verify the person’s identity and email. TAGS will send the sign-in key directly to this address.
          </p>
        )}
        <form onSubmit={submit}>
          {!editing.id && (
            <div className="tags-form">
              <label className="wide">
                Trustee profile
                <select
                  name="trusteeId"
                  defaultValue=""
                  onChange={(e) => {
                    const trustee = trustees.find((t) => t.id === e.target.value)
                    if (!trustee) return
                    const [first, ...rest] = trustee.name.split(' ')
                    const inputs = e.target.form.elements
                    inputs.firstName.value = first
                    inputs.lastName.value = rest.join(' ')
                  }}
                >
                  <option value="">Match by full name</option>
                  <TrusteeOptions trustees={trustees} />
                </select>
              </label>
              <label>
                First name
                <input name="firstName" required maxLength={80} />
              </label>
              <label>
                Last name
                <input name="lastName" required maxLength={80} />
              </label>
              <label className="wide">
                Sign-in email
                <input type="email" name="email" autoComplete="off" required maxLength={254} />
              </label>
            </div>
          )}
          <GrantTable value={grants} change={setGrants} busy={busy} />
          <div className="record-actions">
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
            <button
              className="button button-green"
              disabled={busy || (!editing.id && (!emailConfigured || !Object.keys(grants).length))}
            >
              {editing.id
                ? Object.keys(grants).length
                  ? 'Save access'
                  : 'Revoke access'
                : 'Create sign-in and email key'}
            </button>
          </div>
        </form>
      </>
    )
  return (
    <>
      <div className="panel-head">
        <h2>User access</h2>
        <button className="button button-green" disabled={busy || !emailConfigured} onClick={() => edit({})}>
          <UserPlus size={18} />
          Add user
        </button>
      </div>
      {!emailConfigured && (
        <p role="alert" className="problem">
          Sign-in emails are paused. Configure Resend to create sign-ins or replace keys. You can still manage
          existing permissions.
        </p>
      )}
      <p className="admin-access">
        <ShieldCheck size={19} /> Admins have full access to every feature. Only admins can create sign-ins or
        change permissions.
      </p>
      {error ? (
        <p role="alert" className="problem">
          {error}
        </p>
      ) : !accounts ? (
        <p>Loading accounts…</p>
      ) : !accounts.length ? (
        <p className="quiet">No additional users yet. Choose Add user to give someone access.</p>
      ) : (
        accounts.map((account) => (
          <article key={account.id} className="record access-record">
            <div>
              <strong>
                {account.firstName} {account.lastName}
              </strong>
              <p>{account.email}</p>
              {!Object.keys(account.permissions).length ? (
                <p>Access revoked</p>
              ) : (
                Object.entries(account.permissions).map(([feature, granted]) => (
                  <p key={feature}>
                    {features[feature]} · {granted.join(', ')}
                  </p>
                ))
              )}
              <AccountPortrait
                key={account.trusteeId}
                account={account}
                trustees={trustees}
                save={save}
                busy={busy}
              />
            </div>
            <div className="record-actions">
              <button className="button secondary" disabled={busy} onClick={() => edit(account)}>
                Edit access
              </button>
              <button
                className="text-link"
                disabled={busy || !emailConfigured}
                onClick={() => rotate(account)}
              >
                Email replacement key
              </button>
            </div>
          </article>
        ))
      )}
    </>
  )
}
