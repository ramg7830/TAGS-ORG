import { useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { genders, householdLimit, maxAge, plans } from '../content/membership'
import { stLouisDate } from '../content/events'

export function MembershipPlan({ plan, onChange }) {
  const [year] = useState(() => stLouisDate().slice(0, 4))
  return (
    <div className="wide membership-plan">
      <label>
        Membership type
        <select name="plan" required value={plan} onChange={(e) => onChange(e.target.value)}>
          {Object.entries(plans).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <label>
        Membership year
        <input name="year" readOnly value={year} />
      </label>
    </div>
  )
}

export function AgeGender({ prefix = '' }) {
  return (
    <div className="wide age-gender">
      <label>
        Age
        <input
          type="number"
          name={prefix + 'age'}
          min="0"
          max={maxAge}
          step="1"
          inputMode="numeric"
          required
        />
      </label>
      <label>
        Gender
        <select name={prefix + 'gender'} required defaultValue="">
          <option value="" disabled>
            Select gender
          </option>
          {genders.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
    </div>
  )
}

export function FamilyMembers({ enabled }) {
  const nextKey = useRef(0)
  const [keys, setKeys] = useState([])
  const count = keys.length + 1
  return (
    <fieldset className="wide family-section" hidden={!enabled} disabled={!enabled}>
      <legend>Family members</legend>
      <p aria-live="polite">
        <strong>
          {count} of {householdLimit}
        </strong>{' '}
        people, including you
      </p>
      {keys.map((key, index) => {
        const prefix = `family.${index}.`
        return (
          <fieldset className="family-person" key={key}>
            <legend>Member {index + 2}</legend>
            <button
              type="button"
              className="remove-relative"
              aria-label={`Remove member ${index + 2}`}
              onClick={() => setKeys(keys.filter((id) => id !== key))}
            >
              <X size={15} aria-hidden="true" /> Remove
            </button>
            <div className="tags-form">
              <label>
                First name
                <input name={prefix + 'firstName'} autoComplete="off" required maxLength={60} />
              </label>
              <label>
                Last name
                <input name={prefix + 'lastName'} autoComplete="off" required maxLength={60} />
              </label>
              <AgeGender prefix={prefix} />
            </div>
          </fieldset>
        )
      })}
      {count < householdLimit && (
        <button
          type="button"
          className="add-relative"
          onClick={() => setKeys([...keys, nextKey.current++])}
        >
          <Plus size={18} aria-hidden="true" /> Add family member
        </button>
      )}
    </fieldset>
  )
}

export function collectFamily(data) {
  const family = []
  for (const [name, value] of Object.entries(data)) {
    if (!name.startsWith('family.')) continue
    const [, index, field] = name.split('.')
    family[index] ??= {}
    family[index][field] = value
    delete data[name]
  }
  return family
}
