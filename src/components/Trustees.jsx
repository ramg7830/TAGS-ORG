import { useEffect, useRef, useState } from 'react'
import { UserPlus, Trash2 } from 'lucide-react'
import { Portrait } from './Team'

export default function Trustees({ data, save, busy }) {
  const [name, setName] = useState('')
  const [removing, setRemoving] = useState(null)
  const confirmation = useRef(null)
  useEffect(() => {
    if (!removing) return
    confirmation.current?.focus({ preventScroll: true })
    confirmation.current?.scrollIntoView({ block: 'nearest' })
  }, [removing])
  const offices = new Map(data.committee.map(({ id, role }) => [id, role]))

  function add(e) {
    e.preventDefault()
    if (!name.trim()) return
    save('trustees', 'POST', { name: name.trim() }, 'Trustee added to Our Team.', () => {
      setName('')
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
      <h2>
        Trustees <span className="trustee-count">{data.trustees.length}</span>
      </h2>
      <p>Changes appear on the public Our Team page. Assign offices under Executives Committee.</p>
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
        <button className="button button-green" disabled={busy || !name.trim()}>
          <UserPlus size={18} aria-hidden="true" /> Add trustee
        </button>
      </form>
      {!data.trustees.length && <p className="quiet">No trustees yet. Add a name above to get started.</p>}
      <ul className="trustee-list" aria-label="Current trustees">
        {data.trustees.map((person) => {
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
            </li>
          )
        })}
      </ul>
    </>
  )
}
