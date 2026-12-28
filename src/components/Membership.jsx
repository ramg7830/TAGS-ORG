import { useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { duesCents, formatDues, genders, householdLimit, maxAge, plans, zelleRecipient } from '../content/membership'
import { stLouisDate } from '../content/events'

export function MembershipPlan({ plan, onChange, years }) {
  const [year] = useState(() => Number(stLouisDate().slice(0, 4)))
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
        <select name="year" required defaultValue={years?.[0] ?? year}>
          {(years ?? [year, year + 1]).map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </select>
      </label>
    </div>
  )
}

export function PaymentMethod({ value, onChange }) {
  return (
    <label className="wide">
      Payment method
      <select name="paymentMethod" required value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="zelle">Zelle</option>
        <option value="cash">Cash at event</option>
      </select>
    </label>
  )
}

export function MembershipPayment({ plan, events, email, renewal = false }) {
  const [method, setMethod] = useState('zelle')
  const cash = method === 'cash'
  const fee = formatDues(duesCents[plan])
  return (
    <>
      <PaymentMethod value={method} onChange={setMethod} />
      <p className="wide payment-instructions" id="payment-instructions" role="status" aria-atomic="true">
        {renewal ? (
          <>Renewal fee · <strong>{fee}</strong> for {plans[plan]}.{' '}
            {cash ? 'Confirm cash received on the Membership approvals page.' : 'Enter a new Zelle transaction ID.'}
          </>
        ) : cash ? (
          <>
            Please pay <strong>{fee}</strong> for {plans[plan]} to a TAGS representative at the event.
            We’ll approve your membership after verifying your cash payment.
          </>
        ) : (
          <>
            For {plans[plan]}, send <strong>{fee}</strong> via Zelle to <strong>{zelleRecipient}</strong>.
            Enter your Zelle transaction ID below.
          </>
        )}
      </p>
      {cash ? (
        <label key="cash" className="wide">
          Event name (optional)
          <input name="cashEvent" list="cash-events" maxLength={120} autoComplete="off"
            aria-describedby="payment-instructions" placeholder="Choose or enter an event" />
          <datalist id="cash-events">
            {events.map((event) => (
              <option key={event.id} value={event.title + ' · ' + event.date} />
            ))}
          </datalist>
        </label>
      ) : (
        <label key="zelle" className="wide">
          Payment transaction ID (required)
          <input
            name="transactionId"
            aria-describedby="payment-instructions"
            autoComplete="off"
            maxLength={128}
            required
            pattern=".*\S.*"
            placeholder="Reference from your payment receipt"
          />
        </label>
      )}
      {!renewal && <p className="wide">
        {!cash && 'Use the transaction ID only. Never enter a card or bank account number. '}
        <a className="contact-help" href={'mailto:' + email}>Contact TAGS about dues</a>.
      </p>}
    </>
  )
}

export function AgeGender({ prefix = '', person }) {
  return (
    <div className="wide age-gender">
      <label>
        Age
        <input
          type="number"
          name={prefix + 'age'}
          defaultValue={person?.age ?? ''}
          min="0"
          max={maxAge}
          step="1"
          inputMode="numeric"
          required
        />
      </label>
      <label>
        Gender
        <select name={prefix + 'gender'} required defaultValue={person?.gender || ''}>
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

export function FamilyMembers({ enabled, initial = [] }) {
  const nextKey = useRef(initial.length)
  const [keys, setKeys] = useState(() => initial.map((_, i) => i))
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
                <input name={prefix + 'firstName'} defaultValue={initial[key]?.firstName} autoComplete="off" required maxLength={60} />
              </label>
              <label>
                Last name
                <input name={prefix + 'lastName'} defaultValue={initial[key]?.lastName} autoComplete="off" required maxLength={60} />
              </label>
              <AgeGender prefix={prefix} person={initial[key]} />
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
