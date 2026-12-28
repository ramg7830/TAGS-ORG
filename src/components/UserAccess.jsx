import { useEffect, useState } from 'react'
import { ShieldCheck, UserPlus } from 'lucide-react'
import { actions, features, allowed } from '../content/permissions'
import { Portrait } from './Team'
import { api } from '../api'

function GrantTable({ value, change, busy, isSuperAdmin }) {
  const columns = isSuperAdmin ? actions : ['READ', 'WRITE']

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
            {columns.map((a) => (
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
              {columns.map((a) => (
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
        {isSuperAdmin
          ? 'Select all three for full access to a feature.'
          : 'You can change READ and WRITE. Other permissions stay unchanged.'}{' '}
        WRITE alone keeps private lists hidden.
      </p>
      <p className="access-hint">
        Signups currently support READ only.
        {isSuperAdmin && ' DELETE applies to trustees, photos and committee seats.'}
      </p>
      <details className="access-help">
        <summary>What can each permission do?</summary>
        <p>
          READ shows records. WRITE allows changes, such as adding events, reviewing a known application or
          assigning officers. Viewing existing records to edit them requires READ too.
        </p>
        {isSuperAdmin && (
          <p>
            DELETE allows removing trustees, photos and committee assignments. Removing an officer from Trustees
            also requires committee DELETE.
          </p>
        )}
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

export default function UserAccess({
  save, busy, version, onExpired, trustees, emailConfigured, isSuperAdmin,
}) {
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
  const hasGrants = Object.keys(grants).length > 0
  const revoking = editing?.id && !hasGrants && isSuperAdmin
  function submit(e) {
    e.preventDefault()
    if (!hasGrants && !revoking) return
    if (editing.id) {
      if (
        revoking &&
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
        { ...body, permissions: grants },
        `Account created. Sign-in email accepted for delivery to ${body.email.trim()}.`,
        () => setEditing(null),
      )
    }
  }
  function rotate(account) {
    if (
      confirm(
        `Email a temporary password to ${account.email}? Once the email provider accepts the message, the old password and existing sessions will stop working.`,
      )
    )
      save(
        'access/' + account.id + '/key',
        'POST',
        { revision: account.revision },
        `Temporary password email accepted for delivery to ${account.email}.`,
      )
  }
  function toggleAdmin(account) {
    const effect = account.isAdmin
      ? Object.keys(account.permissions).length
        ? 'Their previous staff permissions will apply.'
        : 'They have no staff permissions and will lose sign-in access.'
      : 'They will have full access to other dashboard tools and can manage staff READ and WRITE permissions.'
    const action = account.isAdmin ? 'Remove Admin from' : 'Grant Admin to'
    if (!confirm(`${action} ${account.email}? ${effect} Their current sessions will end.`)) return
    save(
      'access/' + account.id + '/role',
      'PUT',
      { isAdmin: !account.isAdmin, revision: account.revision },
      `Admin role ${account.isAdmin ? 'removed from' : 'granted to'} ${account.email}.`,
    )
  }
  function remove(account) {
    const message = `Delete the sign-in for ${account.email}? Their password and sessions will stop working. Existing records will be kept.`
    if (confirm(message))
      save(
        'access/' + account.id,
        'DELETE',
        { revision: account.revision },
        `Deleted sign-in for ${account.email}.`,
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
            Verify the person’s identity and email. TAGS will send a temporary password and setup link directly to this address.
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
          <GrantTable value={grants} change={setGrants} busy={busy} isSuperAdmin={isSuperAdmin} />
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
              disabled={busy || (!editing.id && !emailConfigured) || (!hasGrants && !revoking)}
            >
              {editing.id
                ? revoking
                  ? 'Revoke access'
                  : 'Save access'
                : 'Create user and email temporary password'}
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
          Sign-in emails are paused. Configure Resend to create sign-ins or send temporary passwords. You can still manage
          existing permissions.
        </p>
      )}
      <p className="admin-access">
        <ShieldCheck size={19} />
        {isSuperAdmin
          ? 'You can manage all staff permissions, grant or remove the Admin role, and delete sign-ins.'
          : 'You can add staff and manage READ and WRITE. Only a Super-Admin can change DELETE permissions, revoke access, delete users or manage Admin roles.'}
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
              {account.isAdmin ? (
                <p>Admin · Manages staff READ and WRITE permissions</p>
              ) : !Object.keys(account.permissions).length ? (
                <p>Access revoked</p>
              ) : (
                Object.entries(account.permissions).map(([feature, granted]) => (
                  <p key={feature}>
                    {features[feature]} · {granted.join(', ')}
                  </p>
                ))
              )}
              {!account.isAdmin && (
                <AccountPortrait
                  key={account.trusteeId}
                  account={account}
                  trustees={trustees}
                  save={save}
                  busy={busy}
                />
              )}
            </div>
            <div className="record-actions">
              {!account.isAdmin && (
                <>
                  <button className="button secondary" disabled={busy} onClick={() => edit(account)}>
                    Edit access
                  </button>
                  <button
                    className="text-link"
                    disabled={busy || !emailConfigured}
                    onClick={() => rotate(account)}
                  >
                    Email temporary password
                  </button>
                </>
              )}
              {isSuperAdmin && (
                <>
                  <button className="button secondary" disabled={busy} onClick={() => toggleAdmin(account)}>
                    {account.isAdmin ? 'Remove Admin' : 'Grant Admin'}
                  </button>
                  <button className="text-link delete-user" disabled={busy} onClick={() => remove(account)}>
                    Delete user
                  </button>
                </>
              )}
            </div>
          </article>
        ))
      )}
    </>
  )
}
