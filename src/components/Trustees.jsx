import { useEffect, useRef, useState } from 'react'
import { UserPlus, Trash2, Camera } from 'lucide-react'
import { allowed } from '../content/permissions'
import { Portrait } from './Team'
import TrusteePhoto from './TrusteePhoto'

export default function Trustees({ data, save, busy }) {
  const [name, setName] = useState('')
  const [photo, setPhoto] = useState(null)
  const [editing, setEditing] = useState(null)
  const [removing, setRemoving] = useState(null)
  const confirmation = useRef(null)
  useEffect(() => {
    if (!removing) return
    confirmation.current?.focus({ preventScroll: true })
    confirmation.current?.scrollIntoView({ block: 'nearest' })
  }, [removing])
  const write = allowed(data.permissions, 'trustees', 'WRITE')
  const removeAllowed = allowed(data.permissions, 'trustees', 'DELETE')
  const vacate = allowed(data.permissions, 'committee', 'DELETE')
  const offices = new Map((data.committee || data.publicOffices || []).map(({ id, role }) => [id, role]))

  function updatePhoto(next) {
    if (editing.id) {
      save(
        'trustees/' + editing.id + '/photo',
        next ? 'PUT' : 'DELETE',
        { version: editing.photoVersion, photo: next },
        next ? 'Trustee photo saved.' : 'Photo removed. Initials are now displayed.',
      )
    } else {
      setPhoto(next)
    }
    setEditing(null)
  }

  function add(e) {
    e.preventDefault()
    if (!name.trim()) return
    save('trustees', 'POST', { name: name.trim(), photo }, 'Trustee added to Our Team.', () => {
      setName('')
      setPhoto(null)
      setRemoving(null)
    })
  }

  function remove(trustee, role) {
    const message = role
      ? `${trustee.name} removed. The ${role} position is now open.`
      : `${trustee.name} removed from Our Team.`
    save('trustees/' + trustee.id, 'DELETE', { revision: data.revision }, message, () => setRemoving(null))
  }

  return (
    <>
      {editing && (
        <TrusteePhoto
          allowRemove={!editing.id || removeAllowed}
          removeOnly={!write}
          person={editing}
          onDismiss={() => setEditing(null)}
          onCommit={updatePhoto}
        />
      )}
      <h2>Trustees {data.trustees && <span className="trustee-count">{data.trustees.length}</span>}</h2>
      <p>Changes appear on the public Our Team page. Assign offices under Executives Committee.</p>
      {write && (
        <form className="tags-form add-trustee" onSubmit={add}>
          <label>
            Full name
            <input
              name="trusteeName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Trustee’s full name"
              maxLength={120}
              autoComplete="off"
              required
              disabled={busy}
            />
          </label>
          <button
            type="button"
            className="trustee-photo-button"
            disabled={busy}
            onClick={() => setEditing({ name: name.trim(), photo })}
          >
            {photo ? (
              <Portrait member={{ name: name.trim() || 'New trustee', photo }} />
            ) : (
              <Camera size={18} aria-hidden="true" />
            )}
            {photo ? 'Edit photo' : 'Add photo (optional)'}
          </button>
          <button className="button button-green" disabled={busy || !name.trim()}>
            <UserPlus size={18} aria-hidden="true" /> Add trustee
          </button>
        </form>
      )}
      {data.trustees?.length === 0 && <p className="quiet">No trustees yet.</p>}
      <ul className="trustee-list" aria-label="Current trustees">
        {data.trustees?.map((person) => {
          const role = offices.get(person.id)
          const confirming = removing === person.id
          return (
            <li key={person.id}>
              <Portrait member={person} />
              <div>
                <strong>{person.name}</strong>
                {role && <p>{role}</p>}
              </div>
              {confirming ? (
                <div
                  className="confirm-removal"
                  role="group"
                  ref={confirmation}
                  tabIndex={-1}
                  aria-labelledby="confirm-trustee-name"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setRemoving(null)
                  }}
                >
                  <p id="confirm-trustee-name">
                    Remove {person.name} from Our Team?{role && ` This will leave the ${role} position open.`}
                  </p>
                  <div className="record-actions">
                    <button className="button secondary" disabled={busy} onClick={() => setRemoving(null)}>
                      Cancel
                    </button>
                    <button
                      className="button remove-confirm"
                      disabled={busy}
                      onClick={() => remove(person, role)}
                    >
                      Confirm removal
                    </button>
                  </div>
                </div>
              ) : (
                <div className="trustee-actions">
                  {(write || (removeAllowed && person.photo)) && (
                    <button
                      type="button"
                      className="trustee-photo-button"
                      disabled={busy}
                      aria-label={
                        (!write
                          ? 'Remove photo for '
                          : person.photo
                            ? 'Edit photo for '
                            : 'Upload photo for ') + person.name
                      }
                      onClick={() => {
                        setRemoving(null)
                        setEditing(person)
                      }}
                    >
                      <Camera size={17} aria-hidden="true" />
                      {!write ? 'Remove photo' : person.photo ? 'Edit photo' : 'Upload photo'}
                    </button>
                  )}
                  {removeAllowed && (!role || vacate) && (
                    <button
                      type="button"
                      className="remove-trustee"
                      disabled={busy}
                      aria-label={`Remove ${person.name}`}
                      onClick={() => setRemoving(person.id)}
                    >
                      <Trash2 size={16} aria-hidden="true" /> Remove
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
